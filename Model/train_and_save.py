# train_and_save.py
import os
import json
import argparse
import joblib
import pandas as pd
import torch
import torch.nn as nn
from torch.utils.data import Dataset, DataLoader
from torch.optim import AdamW
from transformers import AutoTokenizer, AutoModel, get_linear_schedule_with_warmup
from sklearn.preprocessing import LabelEncoder
from tqdm.auto import tqdm

# ----- Config -----
MODEL_NAME = "roberta-base"   # change if you want
MAX_LEN = 256
BATCH_SIZE = 8
NUM_EPOCHS = 3
LEARNING_RATE = 2e-5
WEIGHT_DECAY = 0.01
DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
W_PHISH = 2.0
W_FOLDER = 1.0
W_IMPORTANT = 1.0

# ----- Model definition (same architecture used in inference) -----
class MultiTaskEmailModel(nn.Module):
    def __init__(self, model_name: str, num_folders: int, hidden_dropout_prob=0.1):
        super().__init__()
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

# ----- Dataset wrapper -----
class EmailDataset(Dataset):
    def __init__(self, df, tokenizer, max_len=256):
        self.df = df.reset_index(drop=True)
        self.tokenizer = tokenizer
        self.max_len = max_len

    def __len__(self):
        return len(self.df)

    def __getitem__(self, idx):
        row = self.df.iloc[idx]
        subject = str(row.get('subject','') or '')
        body = str(row.get('body','') or '')
        text = subject + " " + self.tokenizer.sep_token + " " + body
        enc = self.tokenizer(text, truncation=True, padding='max_length', max_length=self.max_len, return_tensors='pt')
        input_ids = enc['input_ids'].squeeze(0)
        attention_mask = enc['attention_mask'].squeeze(0)
        phish = torch.tensor(int(row.get('phish', 0)), dtype=torch.float)
        important = torch.tensor(int(row.get('important', 0)), dtype=torch.float)
        folder = int(row['folder_encoded'])  # expect pre-encoded
        return {
            "input_ids": input_ids,
            "attention_mask": attention_mask,
            "phish": phish,
            "important": important,
            "folder": torch.tensor(folder, dtype=torch.long)
        }

# ----- Training procedure -----
def train(df, out_dir, model_name=MODEL_NAME, num_epochs=NUM_EPOCHS):
    os.makedirs(out_dir, exist_ok=True)
    tokenizer = AutoTokenizer.from_pretrained(model_name)
    # label encode folders
    le = LabelEncoder()
    df['folder'] = df['folder'].astype(str)
    le.fit(df['folder'])
    df['folder_encoded'] = le.transform(df['folder'])
    joblib.dump(le, os.path.join(out_dir, "label_encoder.joblib"))
    tokenizer.save_pretrained(os.path.join(out_dir, "tokenizer"))

    ds = EmailDataset(df, tokenizer, max_len=MAX_LEN)
    loader = DataLoader(ds, batch_size=BATCH_SIZE, shuffle=True)

    model = MultiTaskEmailModel(model_name, num_folders=len(le.classes_)).to(DEVICE)
    optimizer = AdamW(model.parameters(), lr=LEARNING_RATE, weight_decay=WEIGHT_DECAY)
    total_steps = len(loader) * num_epochs
    scheduler = get_linear_schedule_with_warmup(optimizer, num_warmup_steps=int(0.06*total_steps), num_training_steps=total_steps)
    bce = nn.BCEWithLogitsLoss()
    ce = nn.CrossEntropyLoss()

    model.train()
    for epoch in range(num_epochs):
        pbar = tqdm(loader, desc=f"Epoch {epoch+1}/{num_epochs}")
        running_loss = 0.0
        for batch in pbar:
            input_ids = batch['input_ids'].to(DEVICE)
            attention_mask = batch['attention_mask'].to(DEVICE)
            phish = batch['phish'].to(DEVICE)
            important = batch['important'].to(DEVICE)
            folder = batch['folder'].to(DEVICE)

            optimizer.zero_grad()
            phish_logit, folder_logits, imp_logit = model(input_ids, attention_mask)
            loss_phish = bce(phish_logit, phish)
            loss_folder = ce(folder_logits, folder)
            loss_imp = bce(imp_logit, important)
            loss = W_PHISH * loss_phish + W_FOLDER * loss_folder + W_IMPORTANT * loss_imp
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            scheduler.step()

            running_loss += loss.item() * input_ids.size(0)
            pbar.set_postfix({"loss": running_loss / ((pbar.n+1) * BATCH_SIZE)})
    # save model state_dict
    model_path = os.path.join(out_dir, "model_state_dict.pt")
    torch.save(model.state_dict(), model_path)
    # save metadata
    meta = {"model_name": model_name, "num_folders": len(le.classes_), "classes": le.classes_.tolist()}
    with open(os.path.join(out_dir, "meta.json"), "w") as f:
        json.dump(meta, f, indent=2)
    print("Saved artifacts to:", out_dir)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", required=True, help="path to train_data.csv")
    parser.add_argument("--out", required=True, help="output artifact dir (e.g. models/email_v1)")
    parser.add_argument("--epochs", type=int, default=NUM_EPOCHS)
    args = parser.parse_args()

    df = pd.read_csv(args.csv)
    # optionally generate 'important' if missing
    if 'important' not in df.columns:
        df['important'] = df['subject'].str.contains("interview|meet|google meet", case=False, na=False).astype(int)
    train(df, args.out, num_epochs=args.epochs)
