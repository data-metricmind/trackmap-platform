// auth-ui.js — Menu compte de l'interface (chargé après le script principal de ui/index.html)
// Utilise les fonctions de la page : $, esc, api, toast, go, routes, render, fmtDate.
// Ajoute : utilisateur connecté et déconnexion en bas du menu, changement de mot de passe,
// écran « Comptes » pour les administrateurs, retour à la connexion si la session expire.
(() => {
  // Session expirée pendant l'utilisation : retour à la page de connexion
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const r = await nativeFetch(...args);
    const url = String(args[0] && args[0].url ? args[0].url : args[0]);
    if (r.status === 401 && !/\/api\/auth\//.test(url)) location.replace('/login');
    return r;
  };

  const css = document.createElement('style');
  css.textContent = `
    .me{border-top:1px solid var(--navy-3);padding:12px 16px 14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    .me .acts{display:flex;gap:6px;width:100%}.me .acts button{flex:1}
    .me .av{width:30px;height:30px;border-radius:50%;background:var(--navy-3);color:#fff;display:grid;place-items:center;font-weight:700;font-size:12px;flex:none}
    .me .who{flex:1;min-width:0}.me .who b{display:block;color:#fff;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .me .who small{color:#8d8fa6;font-size:11px}
    .me button{background:transparent;border:1px solid var(--navy-3);color:#cfd0dc;border-radius:7px;padding:5px 8px;font-size:11.5px}
    .me button:hover{background:var(--navy-2);color:#fff}
    .pw-gen{font-size:12px;margin-left:6px}`;
  document.head.appendChild(css);

  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();
  // 14 caractères sans ambiguïté de lecture (pas de 0/O, 1/l/I)
  const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomPassword = () => { const a = new Uint32Array(14); crypto.getRandomValues(a); return Array.from(a, (n) => ALPHABET[n % ALPHABET.length]).join(''); };

  function passwordModal() {
    document.body.insertAdjacentHTML('beforeend', `<div class="modal-bg" id="pwModal"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="pwT" style="max-width:420px">
      <h2 id="pwT" style="margin-top:0">Changer mon mot de passe</h2>
      <label for="pwC">Mot de passe actuel</label><input id="pwC" type="password" autocomplete="current-password" style="width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:8px">
      <label for="pwN">Nouveau mot de passe</label><input id="pwN" type="password" autocomplete="new-password" style="width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:8px">
      <div class="hint">10 caractères minimum. Tes autres appareils seront déconnectés.</div>
      <div class="err" id="pwE"></div>
      <div class="actions" style="justify-content:flex-end"><button class="btn ghost sm" id="pwX">Annuler</button><button class="btn sm" id="pwOk">Enregistrer</button></div>
    </div></div>`);
    const close = () => $('#pwModal').remove();
    $('#pwX').onclick = close; $('#pwModal').onclick = (e) => { if (e.target.id === 'pwModal') close(); };
    $('#pwOk').onclick = async () => {
      try { await api('/api/auth/password', { method: 'POST', body: JSON.stringify({ current: $('#pwC').value, password: $('#pwN').value }) }); close(); toast('Mot de passe changé'); }
      catch (e) { $('#pwE').textContent = e.message; }
    };
    $('#pwC').focus();
  }

  // ---------- Écran « Comptes » (administrateurs) ----------
  async function viewComptes() {
    const d = await api('/api/users');
    const me = window.TM_USER || {};
    $('#view').innerHTML = `
      <h1>Comptes</h1>
      <p class="sub">Les personnes qui peuvent se connecter à TrackMap. Elles partagent les mêmes audits, plans, suivi des sites et profil agence.</p>
      <div class="grid2">
        <div class="card"><h2>Comptes existants</h2>
          <table><thead><tr><th>Nom</th><th>Rôle</th><th>Dernière connexion</th><th></th></tr></thead><tbody>
          ${d.users.map((u) => `<tr><td><b>${esc(u.name)}</b><div class="small muted">${esc(u.email)}</div></td><td class="small">${esc(u.roleLabel)}</td>
            <td class="small">${u.lastLoginAt ? fmtDate(u.lastLoginAt) : '<span class="muted">jamais</span>'}</td>
            <td style="white-space:nowrap">${u.email === me.email ? '<span class="small muted">toi</span>' : `<button class="btn ghost sm" data-reset="${esc(u.email)}">Nouveau mot de passe</button> <button class="btn ghost sm" data-del="${esc(u.email)}">Supprimer</button>`}</td></tr>`).join('')}
          </tbody></table>
        </div>
        <div class="card"><h2>Créer un compte</h2>
          <form id="uf">
            <label for="un">Nom</label><input id="un" type="text" required>
            <label for="ue">E-mail</label><input id="ue" type="text" required>
            <label for="up">Mot de passe provisoire <a href="#" class="pw-gen" id="ug">générer</a></label><input id="up" type="text" autocomplete="off" required>
            <div class="hint">10 caractères minimum. Transmets-le par un autre canal que l'e-mail ; la personne le change ensuite depuis le menu en bas à gauche.</div>
            <label for="ur">Rôle</label><select id="ur" style="width:100%;padding:9px;border:1px solid var(--line);border-radius:8px">${Object.entries(d.roles).map(([k, t]) => `<option value="${k}" ${k === 'consultant' ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>
            <div class="hint">Administrateur : peut aussi créer et supprimer des comptes.</div>
            <div class="actions"><button class="btn" type="submit">Créer le compte</button></div>
            <div class="err" id="uerr"></div>
          </form>
        </div>
      </div>`;
    $('#ug').onclick = (e) => { e.preventDefault(); $('#up').value = randomPassword(); };
    $('#uf').onsubmit = async (e) => {
      e.preventDefault();
      try { await api('/api/users', { method: 'POST', body: JSON.stringify({ name: $('#un').value, email: $('#ue').value, password: $('#up').value, role: $('#ur').value }) }); toast('Compte créé'); viewComptes(); }
      catch (err) { $('#uerr').textContent = err.message; }
    };
    document.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => {
      if (!confirm(`Supprimer le compte ${b.dataset.del} ? Ses audits et plans restent dans TrackMap.`)) return;
      try { await api(`/api/users/${encodeURIComponent(b.dataset.del)}/delete`, { method: 'POST' }); toast('Compte supprimé'); viewComptes(); } catch (err) { toast(err.message); }
    }; });
    document.querySelectorAll('[data-reset]').forEach((b) => { b.onclick = async () => {
      const pw = randomPassword();
      try { await api(`/api/users/${encodeURIComponent(b.dataset.reset)}/reset`, { method: 'POST', body: JSON.stringify({ password: pw }) }); prompt('Nouveau mot de passe provisoire (à transmettre, il ne sera plus affiché) :', pw); viewComptes(); } catch (err) { toast(err.message); }
    }; });
  }

  // ---------- Menu compte ----------
  api('/api/auth/me').then(({ user }) => {
    window.TM_USER = user;
    $('aside').insertAdjacentHTML('beforeend', `<div class="me"><div class="av">${esc(initials(user.name))}</div>
      <div class="who"><b title="${esc(user.email)}">${esc(user.name)}</b><small>${esc(user.roleLabel)}</small></div>
      <div class="acts"><button type="button" id="mePw" title="Changer mon mot de passe">Mot de passe</button><button type="button" id="meOut">Déconnexion</button></div></div>`);
    $('#mePw').onclick = passwordModal;
    $('#meOut').onclick = async () => { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); location.replace('/login'); };
    if (user.role === 'admin') {
      routes.comptes = viewComptes;
      // v0.37.30 : la gestion des comptes rejoint « Réglages », en bas du menu
      $('.nav').insertAdjacentHTML('beforeend', '<button class="sub" data-nav="comptes"><span class="ic">›</span>Utilisateurs</button>');
      $('[data-nav="comptes"]').onclick = () => go('comptes');
      if (location.hash.replace(/^#\/?/, '').split('/')[0] === 'comptes') render();
    }
  }).catch(() => {});
})();
