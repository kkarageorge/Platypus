/* Hands the one-time sign-in code to the mail program on this same computer. The code can't be used without a secret only that program holds. */
(function(){const c=new URLSearchParams(location.search).get("code"),t=document.getElementById("t");history.replaceState(null,"",location.pathname);
  if(!c||!/^[A-Za-z0-9-]{10,200}$/.test(c)){t.textContent="The sign-in didn't finish. Close this tab and try again.";return}
  location.replace("http://127.0.0.1:47613/done?code="+c)})();
