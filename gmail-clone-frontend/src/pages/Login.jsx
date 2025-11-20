import React from 'react';

export default function Login(){
  const startGoogle = () => {
    // Redirect browser to backend OAuth entry
    window.location.href = 'http://localhost:5000/auth/google';
  };

  return (
    <div style={{display:'flex',height:'100vh',alignItems:'center',justifyContent:'center',flexDirection:'column'}}>
      <h1>Gmail Clone</h1>
      <button onClick={startGoogle} style={{padding:'10px 20px', fontSize:16}}>Login with Google</button>
      <p style={{marginTop:20, color:'#666'}}>Uses Gmail API (readonly)</p>
    </div>
  );
}
