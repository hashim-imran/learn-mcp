export function renderLoginPage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Sign In — Stockroom MCP</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #0f172a;
      color: #f8fafc;
      padding: 16px;
    }
    .card {
      width: 100%;
      max-width: 400px;
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 14px;
      padding: 24px;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);
    }
    h1 { margin: 0 0 6px; font-size: 20px; }
    p.sub { margin: 0 0 18px; color: #94a3b8; font-size: 13px; }
    .tabs { display: flex; gap: 8px; margin-bottom: 16px; }
    .tab {
      flex: 1;
      padding: 8px;
      border: 1px solid #334155;
      background: #0f172a;
      color: #94a3b8;
      border-radius: 8px;
      cursor: pointer;
      font-weight: 600;
    }
    .tab.active { background: #2563eb; border-color: #2563eb; color: #fff; }
    label { display: block; font-size: 12px; color: #cbd5e1; margin: 10px 0 4px; }
    input {
      width: 100%;
      padding: 10px 12px;
      border-radius: 8px;
      border: 1px solid #334155;
      background: #0f172a;
      color: #f8fafc;
      font-size: 14px;
    }
    button.submit {
      width: 100%;
      margin-top: 16px;
      padding: 11px;
      border: none;
      border-radius: 8px;
      background: #2563eb;
      color: #fff;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    button.submit:disabled { opacity: 0.6; cursor: wait; }
    .msg { margin-top: 12px; font-size: 13px; min-height: 18px; }
    .err { color: #fca5a5; }
    .ok { color: #86efac; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Stockroom Notes MCP</h1>
    <p class="sub">Sign in or create an account to connect your MCP client.</p>
    <div class="tabs">
      <button type="button" class="tab active" id="tab-signin">Sign In</button>
      <button type="button" class="tab" id="tab-signup">Create Account</button>
    </div>
    <form id="auth-form">
      <div id="name-wrap" style="display:none;">
        <label for="name">Full Name</label>
        <input id="name" type="text" autocomplete="name" placeholder="Hashim Imran" />
      </div>
      <label for="email">Email</label>
      <input id="email" type="email" required autocomplete="email" placeholder="you@company.com" />
      <label for="password">Password</label>
      <input id="password" type="password" required minlength="8" autocomplete="current-password" placeholder="At least 8 characters" />
      <button class="submit" id="submit-btn" type="submit">Sign In</button>
      <div class="msg" id="msg"></div>
    </form>
  </div>
  <script>
    let mode = "signin";
    const tabIn = document.getElementById("tab-signin");
    const tabUp = document.getElementById("tab-signup");
    const nameWrap = document.getElementById("name-wrap");
    const submitBtn = document.getElementById("submit-btn");
    const msg = document.getElementById("msg");

    function setMode(next) {
      mode = next;
      tabIn.classList.toggle("active", mode === "signin");
      tabUp.classList.toggle("active", mode === "signup");
      nameWrap.style.display = mode === "signup" ? "block" : "none";
      submitBtn.textContent = mode === "signin" ? "Sign In" : "Create Account";
      msg.textContent = "";
    }
    tabIn.onclick = () => setMode("signin");
    tabUp.onclick = () => setMode("signup");

    document.getElementById("auth-form").onsubmit = async (e) => {
      e.preventDefault();
      submitBtn.disabled = true;
      msg.className = "msg";
      msg.textContent = "Authenticating...";
      const email = document.getElementById("email").value.trim();
      const password = document.getElementById("password").value;
      const name = document.getElementById("name").value.trim() || email.split("@")[0];

      const endpoint = mode === "signin" ? "/api/auth/sign-in/email" : "/api/auth/sign-up/email";
      const payload = mode === "signin" ? { email, password } : { email, password, name };

      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          msg.className = "msg err";
          msg.textContent = data.message || data.error || "Authentication failed";
          submitBtn.disabled = false;
          return;
        }
        msg.className = "msg ok";
        msg.textContent = "Signed in! Continuing...";
        if (window.location.search) {
          window.location.href = "/api/auth/oauth2/authorize" + window.location.search;
        } else {
          msg.textContent = "Signed in as " + (data.user?.email || email);
          submitBtn.disabled = false;
        }
      } catch (err) {
        msg.className = "msg err";
        msg.textContent = err instanceof Error ? err.message : "Network error";
        submitBtn.disabled = false;
      }
    };
  </script>
</body>
</html>`;
}

export function renderConsentPage(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Authorize Access — Stockroom MCP</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #0f172a;
      color: #f8fafc;
      padding: 16px;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 14px;
      padding: 24px;
      box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);
    }
    h1 { margin: 0 0 8px; font-size: 20px; }
    p { color: #cbd5e1; font-size: 14px; line-height: 1.5; }
    .box {
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 8px;
      padding: 12px;
      margin: 14px 0;
      font-size: 13px;
      word-break: break-all;
    }
    .actions { display: flex; gap: 10px; margin-top: 18px; }
    button {
      flex: 1;
      padding: 11px;
      border: none;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    .approve { background: #16a34a; color: #fff; }
    .deny { background: #334155; color: #f8fafc; }
    .msg { margin-top: 12px; font-size: 13px; color: #fca5a5; min-height: 18px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Authorize MCP Client</h1>
    <p>An application is requesting access to your Stockroom Notes MCP server.</p>
    <div class="box">
      <div><strong>Client:</strong> <span id="client-id">MCP Client</span></div>
      <div style="margin-top:6px;"><strong>Scopes:</strong> <span id="scopes">openid profile email</span></div>
    </div>
    <div class="actions">
      <button type="button" class="deny" id="deny-btn">Deny</button>
      <button type="button" class="approve" id="approve-btn">Approve Access</button>
    </div>
    <div class="msg" id="msg"></div>
  </div>
  <script>
    const params = new URLSearchParams(window.location.search);
    document.getElementById("client-id").textContent = params.get("client_id") || "MCP Client";
    document.getElementById("scopes").textContent = params.get("scope") || "openid profile email";
    const msg = document.getElementById("msg");

    async function sendConsent(accept) {
      document.getElementById("approve-btn").disabled = true;
      document.getElementById("deny-btn").disabled = true;
      msg.textContent = "";
      try {
        const res = await fetch("/api/auth/oauth2/consent", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            accept,
            oauth_query: window.location.search.replace(/^\\?/, ""),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          msg.textContent = data.message || data.error || "Consent request failed";
          document.getElementById("approve-btn").disabled = false;
          document.getElementById("deny-btn").disabled = false;
          return;
        }
        const target = data.redirectURI || data.uri || data.url;
        if (target) {
          window.location.href = target;
        } else {
          msg.textContent = "Consent recorded, no redirect URL returned.";
        }
      } catch (err) {
        msg.textContent = err instanceof Error ? err.message : "Network error";
        document.getElementById("approve-btn").disabled = false;
        document.getElementById("deny-btn").disabled = false;
      }
    }

    document.getElementById("approve-btn").onclick = () => sendConsent(true);
    document.getElementById("deny-btn").onclick = () => sendConsent(false);
  </script>
</body>
</html>`;
}
