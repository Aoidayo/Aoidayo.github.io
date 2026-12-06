(function () {
  "use strict";

  var encoder = new TextEncoder();
  var decoder = new TextDecoder();

  function bytesFromBase64(value) {
    var binary = atob(value);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function readStoredPassword(key) {
    try {
      var saved = localStorage.getItem("hugo-encrypt:" + key);
      if (saved) return saved;
    } catch (error) {
      // The browser may block persistent storage.
    }
    try {
      return sessionStorage.getItem("hugo-encrypt:" + key) || "";
    } catch (error) {
      return "";
    }
  }

  function storePassword(key, password) {
    try {
      localStorage.setItem("hugo-encrypt:" + key, password);
      sessionStorage.removeItem("hugo-encrypt:" + key);
      return;
    } catch (error) {
      // Keep the existing tab-only behavior if persistent storage is unavailable.
    }
    try {
      sessionStorage.setItem("hugo-encrypt:" + key, password);
    } catch (error) {
      // Decryption still works when browser storage is unavailable.
    }
  }

  function clearStoredPassword(key) {
    try {
      localStorage.removeItem("hugo-encrypt:" + key);
    } catch (error) {
      // Ignore unavailable storage.
    }
    try {
      sessionStorage.removeItem("hugo-encrypt:" + key);
    } catch (error) {
      // Ignore unavailable storage.
    }
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (char) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[char];
    });
  }

  async function decrypt(payload, password) {
    var keyMaterial = await crypto.subtle.importKey(
      "raw",
      encoder.encode(password),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    var key = await crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        hash: "SHA-256",
        salt: bytesFromBase64(payload.salt),
        iterations: payload.iterations
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      false,
      ["decrypt"]
    );
    var plaintext = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: bytesFromBase64(payload.iv)
      },
      key,
      bytesFromBase64(payload.ciphertext)
    );
    return decoder.decode(plaintext);
  }

  function afterUnlock(box) {
    box.dispatchEvent(new Event("hugo-encrypt:unlocked", { bubbles: true }));
    if (typeof renderMathInElement === "function") {
      renderMathInElement(box, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false },
          { left: "\\(", right: "\\)", display: false },
          { left: "\\[", right: "\\]", display: true }
        ]
      });
    }
  }

  function createForm(box, payload) {
    var savedPassword = readStoredPassword(payload.id);

    if (savedPassword) {
      box.classList.add("hugo-encrypt-pending");
      box.textContent = "正在解密...";
      decrypt(payload, savedPassword).then(function (html) {
        storePassword(payload.id, savedPassword);
        box.innerHTML = html;
        box.classList.remove("hugo-encrypt-box", "hugo-encrypt-pending");
        box.classList.add("hugo-encrypt-unlocked");
        afterUnlock(box);
      }).catch(function () {
        clearStoredPassword(payload.id);
        box.classList.remove("hugo-encrypt-pending");
        renderPasswordForm(box, payload);
      });
      return;
    }

    renderPasswordForm(box, payload);
  }

  function renderPasswordForm(box, payload) {
    var form = document.createElement("form");
    form.className = "hugo-encrypt-form";
    form.innerHTML = [
      '<div class="hugo-encrypt-header">',
      '<span class="hugo-encrypt-lock" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg></span>',
      '<div class="hugo-encrypt-copy"><span class="hugo-encrypt-title">受保护内容</span>',
      '<label class="hugo-encrypt-label" for="' + payload.id + '-password">' + escapeHtml(payload.prompt) + '</label></div>',
      '</div>',
      '<div class="hugo-encrypt-row">',
      '<input id="' + payload.id + '-password" class="hugo-encrypt-input" type="password" autocomplete="current-password" placeholder="输入密码" required>',
      '<button class="hugo-encrypt-button" type="submit">解锁</button>',
      "</div>",
      '<p class="hugo-encrypt-hint">解锁后，此浏览器会记住密码</p>',
      '<p class="hugo-encrypt-message" role="status" aria-live="polite"></p>'
    ].join("");

    var input = form.querySelector("input");
    var message = form.querySelector(".hugo-encrypt-message");
    form.addEventListener("submit", async function (event) {
      event.preventDefault();
      var password = input.value;
      message.textContent = "正在解密...";

      try {
        var html = await decrypt(payload, password);
        storePassword(payload.id, password);
        box.innerHTML = html;
        box.classList.remove("hugo-encrypt-box");
        box.classList.add("hugo-encrypt-unlocked");
        afterUnlock(box);
      } catch (error) {
        message.textContent = "密码错误或内容已损坏。";
        input.select();
      }
    });

    box.replaceChildren(form);
  }

  function init() {
    if (!window.crypto || !window.crypto.subtle) {
      document.querySelectorAll("[data-hugo-encrypt]").forEach(function (box) {
        box.textContent = "当前浏览器不支持 Web Crypto，无法解密。";
      });
      return;
    }

    document.querySelectorAll("[data-hugo-encrypt]").forEach(function (box) {
      var payload;
      try {
        payload = JSON.parse(box.querySelector("script").textContent);
      } catch (error) {
        box.textContent = "加密数据读取失败。";
        return;
      }
      createForm(box, payload);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
