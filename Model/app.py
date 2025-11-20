# app.py
import os, joblib, json, re
from fastapi import FastAPI
from pydantic import BaseModel
import torch
import torch.nn as nn
from transformers import AutoTokenizer
from typing import Optional, List, Dict, Any
import numpy as np

# ------- config -------
MODEL_DIR = os.environ.get("MODEL_DIR", "models/email_model_v1")
MODEL_WEIGHTS = os.path.join(MODEL_DIR, "model_state_dict.pt")
TOKENIZER_DIR = os.path.join(MODEL_DIR, "tokenizer")
LABEL_ENCODER_FILE = os.path.join(MODEL_DIR, "label_encoder.joblib")
META_FILE = os.path.join(MODEL_DIR, "meta.json")
MAX_LEN = 256
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

# ------- load artifacts -------
tokenizer = AutoTokenizer.from_pretrained(TOKENIZER_DIR)
label_encoder = joblib.load(LABEL_ENCODER_FILE)
meta = json.load(open(META_FILE))

# model class must match training
class MultiTaskEmailModel(nn.Module):
    def __init__(self, model_name: str, num_folders: int, hidden_dropout_prob=0.1):
        super().__init__()
        from transformers import AutoModel
        self.encoder = AutoModel.from_pretrained(model_name)
        hidden_size = self.encoder.config.hidden_size
        self.dropout = nn.Dropout(hidden_dropout_prob)
        self.phish_head = nn.Sequential(
            nn.Linear(hidden_size, hidden_size//2),
            nn.ReLU(),
            nn.Dropout(hidden_dropout_prob),
            nn.Linear(hidden_size//2, 1)
        )
        self.folder_head = nn.Sequential(
            nn.Linear(hidden_size, hidden_size//2),
            nn.ReLU(),
            nn.Dropout(hidden_dropout_prob),
            nn.Linear(hidden_size//2, num_folders)
        )
        self.important_head = nn.Sequential(
            nn.Linear(hidden_size, hidden_size//2),
            nn.ReLU(),
            nn.Dropout(hidden_dropout_prob),
            nn.Linear(hidden_size//2, 1)
        )

    def forward(self, input_ids, attention_mask):
        enc = self.encoder(input_ids=input_ids, attention_mask=attention_mask, return_dict=True)
        if hasattr(enc, "pooler_output") and enc.pooler_output is not None:
            pooled = enc.pooler_output
        else:
            last_hidden = enc.last_hidden_state
            mask = attention_mask.unsqueeze(-1).expand(last_hidden.size()).float()
            pooled = (last_hidden * mask).sum(1) / mask.sum(1).clamp(min=1e-9)
        pooled = self.dropout(pooled)
        phish_logit = self.phish_head(pooled).squeeze(-1)
        imp_logit = self.important_head(pooled).squeeze(-1)
        folder_logits = self.folder_head(pooled)
        return phish_logit, folder_logits, imp_logit

# instantiate and load weights
model = MultiTaskEmailModel(meta["model_name"], num_folders=meta["num_folders"])
state = torch.load(MODEL_WEIGHTS, map_location=DEVICE)
model.load_state_dict(state)
model.to(DEVICE)
model.eval()

# simple rule regex
MEET_REGEX = re.compile(r"(https?://)?(meet\.google\.com|zoom\.us|teams\.microsoft\.com|https?://[^\s]*zoom|https?://[^\s]*meet)", re.IGNORECASE)
INTERVIEW_KEYWORDS = re.compile(r"\b(interview|job interview)\b", re.IGNORECASE)
HTTP_LINK_RE = re.compile(r"https?://[^\s]+")

# FastAPI
app = FastAPI()

class PredictRequest(BaseModel):
    subject: str
    body: str
    sender: Optional[str] = None
    top_k_folders: Optional[int] = 3

@app.post("/predict")
def predict(req: PredictRequest):
    text = req.subject + " " + tokenizer.sep_token + " " + req.body
    enc = tokenizer(text, truncation=True, padding="max_length", max_length=MAX_LEN, return_tensors="pt")
    input_ids = enc["input_ids"].to(DEVICE)
    attention_mask = enc["attention_mask"].to(DEVICE)
    with torch.no_grad():
        phish_logit, folder_logits, imp_logit = model(input_ids, attention_mask)
        phish_prob = float(torch.sigmoid(phish_logit).cpu().numpy().item())
        imp_prob = float(torch.sigmoid(imp_logit).cpu().numpy().item())
        folder_probs = torch.softmax(folder_logits, dim=1).cpu().numpy().squeeze()
    top_k = max(1, min(10, int(req.top_k_folders)))
    top_idx = folder_probs.argsort()[::-1][:top_k]
    top_folders = [{"folder": str(label_encoder.inverse_transform([int(i)])[0]), "prob": float(folder_probs[i])} for i in top_idx]

    # rules explanation + bump importance if meet/interview
    has_meet = bool(MEET_REGEX.search(req.subject + " " + req.body))
    has_interview = bool(INTERVIEW_KEYWORDS.search(req.subject + " " + req.body))
    has_http = bool(HTTP_LINK_RE.search(req.subject + " " + req.body))
    explanation = {"has_meet": has_meet, "has_interview": has_interview, "has_http_link": has_http, "notes": []}
    final_imp_prob = imp_prob
    if has_meet or has_interview:
        final_imp_prob = max(final_imp_prob, 0.99)
        explanation["notes"].append("Bumped importance due to detected meeting/interview link/keyword")
    return {
        "phish_prob": phish_prob,
        "phish_label": int(phish_prob >= 0.5),
        "important_prob": final_imp_prob,
        "important_label": int(final_imp_prob >= 0.5),
        "top_folders": top_folders,
        "explanation": explanation
    }

@app.get("/health")
def health():
    return {"status": "ok", "device": DEVICE}
