(() => {
  'use strict';

  const host = document.getElementById('simon-game-container');
  if (!host) return;

  const userNode = document.getElementById('display-user');
  const playerName = (userNode?.textContent || 'Jugador').replace('Jugador:', '').trim() || 'Jugador';
  const STORAGE_KEY = `bloque_bistro_tycoon_v1_${playerName.toLocaleLowerCase()}`;
  const OFFLINE_LIMIT_MS = 8 * 60 * 60 * 1000;
  const MAX_LEVEL = 8;
  const BRANCHES = {
    bistro: {
      type: 'restaurant', name: 'Bistró Bloque', product: 'Platos de la casa',
      base: 132, icon: '▦', subtitle: 'Tu primer restaurante', unlockCash: 0,
      unlockRevenue: 0, unlockLevel: 1, color: 'amber'
    },
    cafe: {
      type: 'cafe', name: 'Café Esquina', product: 'Café y postres',
      base: 190, icon: '▤', subtitle: 'Una pausa para el barrio', unlockCash: 2200,
      unlockRevenue: 1600, unlockLevel: 2, color: 'mint'
    },
    bakery: {
      type: 'bakery', name: 'Panadería Miga', product: 'Pan recién hecho',
      base: 245, icon: '▥', subtitle: 'Horneado cada mañana', unlockCash: 6500,
      unlockRevenue: 6500, unlockLevel: 3, color: 'rose'
    },
    market: {
      type: 'market', name: 'Mercado Cubito', product: 'Compras del día',
      base: 330, icon: '▧', subtitle: 'Tu primera tienda', unlockCash: 15000,
      unlockRevenue: 22000, unlockLevel: 4, color: 'blue'
    }
  };
  const ROLE = {
    chef: { name: 'Cocinero', plural: 'Cocineros', cost: 220, wage: 15, boost: 0.17, icon: '▣', description: 'Aumenta la producción de cada local.' },
    server: { name: 'Mesero', plural: 'Meseros', cost: 150, wage: 10, boost: 0.12, icon: '▤', description: 'Atiende más clientes por minuto.' },
    cashier: { name: 'Cajero', plural: 'Cajeros', cost: 180, wage: 12, boost: 0.10, icon: '▦', description: 'Agiliza cada venta del negocio.' }
  };
  const UPGRADES = {
    tables: { name: 'Mesas y asientos', icon: '▦', description: 'Más espacio para recibir clientes.', max: 7 },
    kitchen: { name: 'Cocina equipada', icon: '▣', description: 'Mejora la capacidad de preparar pedidos.', max: 6 },
    marketing: { name: 'Cartel y promoción', icon: '▤', description: 'Atrae nuevos clientes del barrio.', max: 5 }
  };

  const freshBranch = (id) => ({
    id, restored: false, open: false, level: 1, tables: 0,
    kitchen: 0, marketing: 0, staff: { chef: 0, server: 0, cashier: 0 }
  });
  const freshState = () => ({
    version: 1, cash: 760, branches: [freshBranch('bistro')],
    lifetimeRevenue: 0, lifetimeExpenses: 0, lifetimeSales: 0,
    reputation: 0, bestCash: 760, lastUpdated: Date.now(), journal: []
  });

  let selectedBranch = 'bistro';
  let activeTab = 'empresa';
  let lastTick = Date.now();
  let toastTimeout = 0;
  let offlineReport = null;
  let state = loadState();

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return freshState();
      const parsed = JSON.parse(raw);
      if (parsed.version !== 1 || !Array.isArray(parsed.branches)) return freshState();
      const defaults = freshState();
      const clean = {
        ...defaults,
        ...parsed,
        cash: finite(parsed.cash, defaults.cash),
        lifetimeRevenue: finite(parsed.lifetimeRevenue, 0),
        lifetimeExpenses: finite(parsed.lifetimeExpenses, 0),
        lifetimeSales: finite(parsed.lifetimeSales, 0),
        reputation: finite(parsed.reputation, 0),
        bestCash: finite(parsed.bestCash, defaults.bestCash),
        branches: parsed.branches.filter((b) => BRANCHES[b.id]).map((b) => ({
          ...freshBranch(b.id), ...b,
          staff: { ...freshBranch(b.id).staff, ...(b.staff || {}) }
        })),
        journal: Array.isArray(parsed.journal) ? parsed.journal.slice(0, 5) : []
      };
      if (!clean.branches.some((b) => b.id === 'bistro')) clean.branches.unshift(freshBranch('bistro'));
      const elapsed = Math.max(0, Math.min(OFFLINE_LIMIT_MS, Date.now() - finite(parsed.lastUpdated, Date.now())));
      if (elapsed > 5000) {
        const flow = totalsFor(clean);
        const net = (flow.gross - flow.expenses) * elapsed / 60000;
        clean.cash = Math.max(0, clean.cash + net);
        clean.lifetimeRevenue += flow.gross * elapsed / 60000;
        clean.lifetimeExpenses += flow.expenses * elapsed / 60000;
        clean.lifetimeSales += flow.sales * elapsed / 60000;
        clean.bestCash = Math.max(clean.bestCash, clean.cash);
        offlineReport = { elapsed, net: Math.max(0, net) };
      }
      clean.lastUpdated = Date.now();
      return clean;
    } catch (error) {
      console.warn('No se pudo leer la partida guardada.', error);
      return freshState();
    }
  }

  function finite(value, fallback = 0) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function saveState() {
    state.lastUpdated = Date.now();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      const label = document.getElementById('ty-save-state');
      if (label) label.textContent = 'PARTIDA GUARDADA';
    } catch (error) {
      const label = document.getElementById('ty-save-state');
      if (label) label.textContent = 'NO SE PUDO GUARDAR';
      console.warn('No se pudo guardar la partida.', error);
    }
  }

  function money(value, compact = false) {
    const n = finite(value);
    if (compact && Math.abs(n) >= 1000000) return `$${(n / 1000000).toFixed(2)} M`;
    if (compact && Math.abs(n) >= 10000) return `$${(n / 1000).toFixed(1)} mil`;
    return '$' + Math.floor(Math.max(0, n)).toLocaleString('es-ES');
  }

  function currentLevel(source = state) {
    const earned = finite(source.lifetimeRevenue);
    if (earned >= 100000) return 8;
    if (earned >= 55000) return 7;
    if (earned >= 28000) return 6;
    if (earned >= 13000) return 5;
    if (earned >= 5500) return 4;
    if (earned >= 1800) return 3;
    if (earned >= 400) return 2;
    return 1;
  }

  function nextLevelTarget(level) {
    return ({ 1: 400, 2: 1800, 3: 5500, 4: 13000, 5: 28000, 6: 55000, 7: 100000 })[level] || 100000;
  }

  function branchById(id) {
    return state.branches.find((branch) => branch.id === id);
  }

  function branchGrossPerMinute(branch, source = state) {
    const def = BRANCHES[branch.id];
    if (!branch.restored || !branch.open) return 0;
    const employees = Object.entries(ROLE).reduce((sum, [role, info]) => sum + finite(branch.staff[role]) * info.boost, 0);
    const capacity = 0.55 + branch.tables * 0.16 + branch.kitchen * 0.22 + branch.marketing * 0.13 + employees;
    const demand = 1 + Math.min(source.reputation, 30) * 0.012;
    const level = 1 + Math.max(0, branch.level - 1) * 0.13;
    return def.base * capacity * demand * level;
  }

  function branchExpensesPerMinute(branch) {
    if (!branch.restored || !branch.open) return 0;
    const wages = Object.entries(ROLE).reduce((sum, [role, info]) => sum + finite(branch.staff[role]) * info.wage, 0);
    return 7 + wages + branch.tables * 1.5 + branch.kitchen * 4 + branch.marketing * 2;
  }

  function totalsFor(source = state) {
    let gross = 0, expenses = 0, sales = 0;
    for (const branch of source.branches) {
      gross += branchGrossPerMinute(branch, source);
      expenses += branchExpensesPerMinute(branch);
      const multiplier = branch.open && branch.restored ? (1 + branch.tables * 0.14 + branch.staff.server * 0.09) : 0;
      sales += (BRANCHES[branch.id]?.base || 0) * multiplier / 18;
    }
    return { gross, expenses, net: gross - expenses, sales };
  }

  function addJournal(message) {
    state.journal.unshift({ message, at: Date.now() });
    state.journal = state.journal.slice(0, 5);
  }

  function toast(message, kind = 'ok') {
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => {
      const node = document.getElementById('ty-toast');
      if (!node) return;
      node.textContent = message;
      node.dataset.kind = kind;
      node.hidden = false;
      toastTimeout = window.setTimeout(() => { node.hidden = true; }, 3200);
    }, 0);
  }

  function canPay(cost) {
    return state.cash >= cost;
  }

  function spend(cost, message) {
    if (!canPay(cost)) {
      toast(`Te faltan ${money(cost - state.cash)} para eso.`, 'warn');
      return false;
    }
    state.cash -= cost;
    addJournal(message);
    return true;
  }

  function purchaseRepair() {
    const branch = branchById('bistro');
    if (!branch || branch.restored) return;
    const cost = 420;
    if (!spend(cost, 'Restauraste el Bistró Bloque.')) return;
    branch.restored = true;
    branch.open = true;
    branch.tables = 1;
    state.reputation = Math.max(1, state.reputation);
    toast('¡El local abrió sus puertas! Ya hay ventas automáticas.');
    render();
  }

  function upgradeCost(branch, kind) {
    const level = finite(branch[kind]);
    const factors = { tables: 160, kitchen: 210, marketing: 260 };
    return Math.round(factors[kind] * (level + 1) * Math.pow(1.24, Math.max(0, branch.level - 1)));
  }

  function buyUpgrade(branchId, kind) {
    const branch = branchById(branchId);
    if (!branch || !branch.restored || !UPGRADES[kind]) return;
    const limit = UPGRADES[kind].max;
    if (branch[kind] >= limit) return toast('Esta mejora ya llegó a su nivel máximo.', 'warn');
    const cost = upgradeCost(branch, kind);
    if (!spend(cost, `${UPGRADES[kind].name} mejorada en ${BRANCHES[branch.id].name}.`)) return;
    branch[kind] += 1;
    if (kind === 'marketing') state.reputation += 1;
    toast(`${UPGRADES[kind].name}: nivel ${branch[kind]}.`);
    render();
  }

  function hire(branchId, role) {
    const branch = branchById(branchId);
    const info = ROLE[role];
    if (!branch || !branch.restored || !info) return;
    if (branch.staff[role] >= 8) return toast(`Máximo de 8 ${info.plural.toLowerCase()} por local.`, 'warn');
    const cost = Math.round(info.cost * (1 + branch.staff[role] * 0.42) * Math.pow(1.12, Math.max(0, branch.level - 1)));
    if (!spend(cost, `Contrataste un/a ${info.name.toLowerCase()} para ${BRANCHES[branch.id].name}.`)) return;
    branch.staff[role] += 1;
    toast(`${info.name} contratado/a.`);
    render();
  }

  function branchUnlockReason(id) {
    const def = BRANCHES[id];
    if (state.branches.some((branch) => branch.id === id)) return 'Abierto';
    if (currentLevel() < def.unlockLevel) return `Alcanza nivel ${def.unlockLevel} de empresa`;
    if (state.lifetimeRevenue < def.unlockRevenue) return `Ventas acumuladas: ${money(def.unlockRevenue)}`;
    if (state.cash < def.unlockCash) return `Capital necesario: ${money(def.unlockCash)}`;
    return 'Listo para abrir';
  }

  function openBranch(id) {
    const def = BRANCHES[id];
    if (!def || state.branches.some((branch) => branch.id === id)) return;
    const reason = branchUnlockReason(id);
    if (reason !== 'Listo para abrir') return toast(reason, 'warn');
    if (!spend(def.unlockCash, `Abriste ${def.name}.`)) return;
    const branch = freshBranch(id);
    branch.restored = true;
    branch.open = true;
    branch.tables = id === 'market' ? 1 : 2;
    state.branches.push(branch);
    state.reputation += 2;
    selectedBranch = id;
    toast(`${def.name} ya está abierto y vendiendo ${def.product.toLowerCase()}.`);
    render();
  }

  function improveBusiness(branchId) {
    const branch = branchById(branchId);
    if (!branch || !branch.restored) return purchaseRepair();
    if (branch.level >= MAX_LEVEL) return toast('Este local llegó al nivel máximo.', 'warn');
    const cost = Math.round(480 * branch.level * Math.pow(1.22, Math.max(0, branch.level - 1)));
    if (!spend(cost, `Mejoraste ${BRANCHES[branch.id].name} al nivel ${branch.level + 1}.`)) return;
    branch.level += 1;
    state.reputation += 1;
    toast(`¡${BRANCHES[branch.id].name} ahora es nivel ${branch.level}!`);
    render();
  }

  function toggleBranch(branchId) {
    const branch = branchById(branchId);
    if (!branch || !branch.restored) return;
    if (branch.open) {
      branch.open = false;
      addJournal(`Cerraste temporalmente ${BRANCHES[branch.id].name}.`);
      toast('Local cerrado. Se detienen ingresos y gastos.');
    } else {
      branch.open = true;
      addJournal(`Volviste a abrir ${BRANCHES[branch.id].name}.`);
      toast('Local abierto. El servicio volvió a empezar.');
    }
    render();
  }

  function tick() {
    const now = Date.now();
    const elapsed = Math.max(0, Math.min(OFFLINE_LIMIT_MS, now - lastTick));
    lastTick = now;
    if (elapsed > 0) {
      const flow = totalsFor();
      const minutes = elapsed / 60000;
      state.cash = Math.max(0, state.cash + flow.net * minutes);
      state.lifetimeRevenue += flow.gross * minutes;
      state.lifetimeExpenses += flow.expenses * minutes;
      state.lifetimeSales += flow.sales * minutes;
      state.bestCash = Math.max(state.bestCash, state.cash);
    }
    renderStatsOnly();
    if (now - finite(state.lastUpdated) >= 12000) saveState();
  }

  function renderStatsOnly() {
    const flow = totalsFor();
    setText('ty-cash', money(state.cash));
    setText('ty-net', `${flow.net >= 0 ? '+' : '−'}${money(Math.abs(flow.net))}/min`);
    setText('ty-revenue', money(state.lifetimeRevenue, true));
    setText('ty-sales', Math.floor(state.lifetimeSales).toLocaleString('es-ES'));
    setText('ty-level', `NIVEL ${currentLevel()}`);
    setText('ty-level-progress', levelProgress());
    const fill = document.getElementById('ty-level-fill');
    if (fill) fill.style.width = `${levelPercent()}%`;
    setText('ty-level-next', currentLevel() >= MAX_LEVEL ? 'Máximo de empresa alcanzado' : `${money(nextLevelTarget(currentLevel()) - state.lifetimeRevenue)} para el siguiente nivel`);
    setText('ty-company-rep', `${state.reputation} reputación`);
  }

  function levelProgress() {
    const level = currentLevel();
    if (level >= MAX_LEVEL) return 'Empresa consolidada';
    const previous = level === 1 ? 0 : nextLevelTarget(level - 1);
    const next = nextLevelTarget(level);
    const within = Math.max(0, Math.min(1, (state.lifetimeRevenue - previous) / (next - previous)));
    return `${money(state.lifetimeRevenue - previous)} / ${money(next - previous)}`;
  }

  function levelPercent() {
    const level = currentLevel();
    if (level >= MAX_LEVEL) return 100;
    const previous = level === 1 ? 0 : nextLevelTarget(level - 1);
    const next = nextLevelTarget(level);
    return Math.max(0, Math.min(100, ((state.lifetimeRevenue - previous) / (next - previous)) * 100));
  }

  function setText(id, text) {
    const element = document.getElementById(id);
    if (element) element.textContent = text;
  }

  function cubeRoom(branch, def) {
    const ruined = !branch.restored;
    const typeClass = `ty-stage--${def.type}`;
    const solidBlocks = ruined ? 5 : Math.min(16, 6 + branch.level * 2);
    const blockOrder = [12, 13, 14, 15, 8, 9, 10, 11, 4, 5, 6, 7, 0, 1, 2, 3];
    const blocks = blockOrder.map((_, index) => `<i class="ty-stage-block ${index < solidBlocks ? 'is-active' : ''}"></i>`).join('');
    return `
      <div class="ty-stage ${ruined ? 'is-ruined' : 'is-open'} ${typeClass}" aria-label="${escapeHTML(def.name)}: ${ruined ? 'local abandonado' : (branch.open ? 'negocio abierto' : 'negocio cerrado')}">
        <div class="ty-stage-caption"><span class="ty-pixel-dot"></span>${ruined ? 'LOCAL ABANDONADO' : (branch.open ? 'NEGOCIO ABIERTO' : 'NEGOCIO CERRADO')}</div>
        <div class="ty-block-grid" aria-hidden="true">${blocks}</div>
        <strong class="ty-stage-name">${escapeHTML(def.name.toUpperCase())}</strong>
        <span class="ty-stage-level">${ruined ? 'PENDIENTE DE REPARACIÓN' : `NIVEL ${branch.level} · ${branch.tables * 4} ASIENTOS`}</span>
      </div>`;
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function renderBranchDetails(branch) {
    const def = BRANCHES[branch.id];
    const flow = branchGrossPerMinute(branch);
    const costs = branchExpensesPerMinute(branch);
    const net = flow - costs;
    const nextCost = branch.level < MAX_LEVEL ? Math.round(480 * branch.level * Math.pow(1.22, Math.max(0, branch.level - 1))) : 0;
    return `
      <div class="ty-business-head">
        <div><span class="ty-eyebrow">${def.subtitle}</span><h2>${escapeHTML(def.name)}</h2></div>
        <span class="ty-status ${branch.open && branch.restored ? 'is-live' : 'is-off'}">${branch.restored ? (branch.open ? '● ABIERTO' : '● CERRADO') : '● EN REPARACIÓN'}</span>
      </div>
      <div class="ty-business-row"><span>Producto principal</span><b>${escapeHTML(def.product)}</b></div>
      <div class="ty-business-row"><span>Ventas brutas</span><b>${money(flow)}/min</b></div>
      <div class="ty-business-row"><span>Gastos operativos</span><b>−${money(costs)}/min</b></div>
      <div class="ty-business-row ty-net-row"><span>Beneficio estimado</span><b>${net < 0 ? '−' : '+'}${money(Math.abs(net))}/min</b></div>
      ${branch.restored ? `
        <div class="ty-business-row"><span>Nivel del local</span><b>${branch.level} / ${MAX_LEVEL}</b></div>
        <div class="ty-business-row"><span>Capacidad</span><b>${branch.tables * 4} asientos</b></div>
        <button class="ty-action-button ${branch.open ? 'is-muted' : ''}" data-action="toggle" data-id="${branch.id}">${branch.open ? 'Cerrar temporalmente' : 'Abrir el negocio'}</button>
        <button class="ty-action-button is-secondary" data-action="business-upgrade" data-id="${branch.id}" ${branch.level >= MAX_LEVEL ? 'disabled' : ''}>Mejorar local · ${branch.level >= MAX_LEVEL ? 'MÁX.' : money(nextCost)}</button>
      ` : `
        <div class="ty-repair-note">Las paredes están agrietadas y el local no puede vender todavía. Repáralo para abrir tu primer negocio.</div>
        <button class="ty-action-button" data-action="repair">Restaurar y abrir · ${money(420)}</button>
      `}`;
  }

  function renderUpgradeCards(branch) {
    if (!branch.restored) return `<div class="ty-empty-panel"><div class="ty-empty-cube">▦</div><h3>Primero, manos a la obra</h3><p>Repara el restaurante abandonado para desbloquear las mejoras del negocio.</p></div>`;
    return Object.entries(UPGRADES).map(([key, upgrade]) => {
      const level = branch[key];
      const cost = upgradeCost(branch, key);
      const full = level >= upgrade.max;
      return `<article class="ty-upgrade-card">
        <div class="ty-upgrade-top"><span class="ty-pixel-icon">${upgrade.icon}</span><span class="ty-level-tag">NIV ${level}/${upgrade.max}</span></div>
        <h3>${upgrade.name}</h3><p>${upgrade.description}</p>
        <div class="ty-upgrade-meter" aria-label="Nivel ${level} de ${upgrade.max}">${Array.from({ length: upgrade.max }, (_, i) => `<i class="${i < level ? 'is-filled' : ''}"></i>`).join('')}</div>
        <button class="ty-action-button is-secondary" data-action="upgrade" data-id="${branch.id}" data-kind="${key}" ${full ? 'disabled' : ''}>${full ? 'Nivel máximo' : `Mejorar · ${money(cost)}`}</button>
      </article>`;
    }).join('');
  }

  function renderStaffCards(branch) {
    if (!branch.restored) return `<div class="ty-empty-panel"><div class="ty-empty-cube">▣</div><h3>El equipo espera</h3><p>Cuando el local vuelva a abrir, podrás contratar personal para atender más clientes.</p></div>`;
    return Object.entries(ROLE).map(([role, info]) => {
      const count = branch.staff[role];
      const cost = Math.round(info.cost * (1 + count * 0.42) * Math.pow(1.12, Math.max(0, branch.level - 1)));
      return `<article class="ty-staff-card">
        <div class="ty-staff-icon">${info.icon}</div>
        <div class="ty-staff-info"><h3>${info.name}</h3><p>${info.description}</p><span>${count} contratado${count === 1 ? '' : 's'} · ${money(info.wage)}/min de sueldo</span></div>
        <button class="ty-hire-button" data-action="hire" data-id="${branch.id}" data-role="${role}" ${count >= 8 ? 'disabled' : ''}>${count >= 8 ? 'Equipo completo' : `Contratar · ${money(cost)}`}</button>
      </article>`;
    }).join('');
  }

  function renderExpansionCards() {
    return Object.entries(BRANCHES).filter(([id]) => id !== 'bistro').map(([id, def]) => {
      const owned = state.branches.some((branch) => branch.id === id);
      const reason = branchUnlockReason(id);
      const branch = branchById(id);
      const flow = branch ? branchGrossPerMinute(branch) : 0;
      return `<article class="ty-expansion-card ${owned ? 'is-owned' : ''} ty-color-${def.color}">
        <div class="ty-expansion-glyph">${def.icon}</div>
        <div class="ty-expansion-copy"><span class="ty-eyebrow">${owned ? 'SUCURSAL ABIERTA' : 'NUEVO NEGOCIO'}</span><h3>${escapeHTML(def.name)}</h3><p>${escapeHTML(def.product)} · ${escapeHTML(def.subtitle)}.</p>${owned ? `<b class="ty-branch-income">${money(flow)}/min brutos</b>` : `<span class="ty-lock-reason">${escapeHTML(reason)}</span>`}</div>
        ${owned ? `<button class="ty-action-button is-secondary" data-action="select" data-id="${id}">Administrar</button>` : `<button class="ty-action-button" data-action="open-branch" data-id="${id}" ${reason !== 'Listo para abrir' ? 'disabled' : ''}>${reason === 'Listo para abrir' ? `Abrir · ${money(def.unlockCash)}` : 'Bloqueado'}</button>`}
      </article>`;
    }).join('');
  }

  function renderJournal() {
    if (!state.journal.length) return '<div class="ty-journal-empty">Aún no hay movimientos. Cada nueva mejora aparecerá aquí.</div>';
    return state.journal.map((entry) => `<div class="ty-journal-line"><span class="ty-journal-square"></span><span>${escapeHTML(entry.message)}</span></div>`).join('');
  }

  function render() {
    const selected = branchById(selectedBranch) || state.branches[0];
    if (!selected) return;
    const def = BRANCHES[selected.id];
    const flow = totalsFor();
    const level = currentLevel();
    const tabs = [
      ['empresa', 'Empresa'], ['mejoras', 'Mejoras'], ['equipo', 'Equipo'], ['expansion', 'Expansión']
    ];
    host.innerHTML = `
      <section class="ty-game" id="ty-game">
        <header class="ty-header">
          <div class="ty-brand"><div class="ty-brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></div><div><span class="ty-eyebrow">SIMULADOR DE NEGOCIOS</span><h1>Bloque <em>Bistró</em></h1></div></div>
          <div class="ty-header-actions"><span id="ty-save-state" class="ty-save-state">PARTIDA GUARDADA</span><button class="ty-fullscreen-button" id="fs-btn" title="Pantalla completa" onclick="toggleFullscreen()">⛶</button><button class="ty-reset-button" data-action="reset" title="Borrar la partida y empezar de nuevo">Reiniciar</button></div>
        </header>
        <div class="ty-kpis">
          <article class="ty-kpi ty-kpi-cash"><span>CAPITAL DISPONIBLE</span><b id="ty-cash">${money(state.cash)}</b><small>Máximo histórico: ${money(state.bestCash, true)}</small></article>
          <article class="ty-kpi"><span>BENEFICIO NETO</span><b id="ty-net">${flow.net >= 0 ? '+' : '−'}${money(Math.abs(flow.net))}/min</b><small>Ventas menos nóminas y operación</small></article>
          <article class="ty-kpi"><span>VENTAS ACUMULADAS</span><b id="ty-revenue">${money(state.lifetimeRevenue, true)}</b><small><span id="ty-sales">${Math.floor(state.lifetimeSales).toLocaleString('es-ES')}</span> pedidos atendidos</small></article>
          <article class="ty-kpi ty-kpi-level"><div class="ty-kpi-level-top"><span id="ty-level">NIVEL ${level}</span><b id="ty-company-rep">${state.reputation} reputación</b></div><div class="ty-level-track"><i id="ty-level-fill" style="width:${levelPercent()}%"></i></div><small id="ty-level-next">${level >= MAX_LEVEL ? 'Empresa consolidada' : `${money(nextLevelTarget(level) - state.lifetimeRevenue)} para el siguiente nivel`}</small></article>
        </div>
        ${offlineReport ? `<aside class="ty-offline-report" role="status"><span class="ty-report-cube">▣</span><div><b>Mientras no estabas, el negocio siguió trabajando.</b><span>Han pasado ${formatDuration(offlineReport.elapsed)} y tus locales sumaron hasta ${money(offlineReport.net)} netos.</span></div><button data-action="dismiss-report" aria-label="Cerrar aviso">×</button></aside>` : ''}
        <div class="ty-main-grid">
          <section class="ty-scene-panel">
            <div class="ty-panel-heading"><div><span class="ty-eyebrow">VISTA DEL LOCAL</span><h2>Tu imperio, bloque a bloque</h2></div><span class="ty-branch-count">${state.branches.length} / ${Object.keys(BRANCHES).length} LOCALES</span></div>
            ${cubeRoom(selected, def)}
            <div class="ty-location-strip">${state.branches.map((branch) => `<button class="ty-location-chip ${branch.id === selected.id ? 'is-selected' : ''}" data-action="select" data-id="${branch.id}"><span class="ty-chip-cube">${BRANCHES[branch.id].icon}</span><span>${escapeHTML(BRANCHES[branch.id].name)}</span><b>${branch.open ? 'ABIERTO' : (branch.restored ? 'CERRADO' : 'ABANDONADO')}</b></button>`).join('')}</div>
          </section>
          <aside class="ty-business-panel">${renderBranchDetails(selected)}</aside>
        </div>
        <nav class="ty-tabs" aria-label="Administrar empresa">${tabs.map(([id, label]) => `<button class="ty-tab ${activeTab === id ? 'is-active' : ''}" data-action="tab" data-tab="${id}">${label}${id === 'expansion' ? `<span>${state.branches.length - 1}/${Object.keys(BRANCHES).length - 1}</span>` : ''}</button>`).join('')}</nav>
        <section class="ty-tab-content" id="ty-tab-content">
          ${activeTab === 'empresa' ? renderCompanyTab(selected, flow) : ''}
          ${activeTab === 'mejoras' ? `<div class="ty-section-title"><div><span class="ty-eyebrow">REINVERSIÓN INTELIGENTE</span><h2>Mejoras para ${escapeHTML(def.name)}</h2></div><p>Elige qué parte del negocio quieres potenciar.</p></div><div class="ty-upgrade-grid">${renderUpgradeCards(selected)}</div>` : ''}
          ${activeTab === 'equipo' ? `<div class="ty-section-title"><div><span class="ty-eyebrow">NÓMINA Y SERVICIO</span><h2>Tu equipo en ${escapeHTML(def.name)}</h2></div><p>El personal aumenta las ventas; sus sueldos se descuentan automáticamente.</p></div><div class="ty-staff-list">${renderStaffCards(selected)}</div>` : ''}
          ${activeTab === 'expansion' ? `<div class="ty-section-title"><div><span class="ty-eyebrow">CRECE MÁS ALLÁ DEL BISTRÓ</span><h2>Expande tu empresa</h2></div><p>Cada nueva sucursal vende productos diferentes y suma ingresos por separado.</p></div><div class="ty-expansion-list">${renderExpansionCards()}</div>` : ''}
        </section>
        <footer class="ty-footer"><div class="ty-journal"><span class="ty-eyebrow">LIBRO DE OPERACIONES</span><div>${renderJournal()}</div></div><div class="ty-footer-note"><b>Progreso guardado en este navegador</b><span>El ingreso sin conexión se calcula hasta un máximo de 8 horas.</span><span>Los datos no se sincronizan entre dispositivos ni se registran en el ranking global.</span></div></footer>
        <div id="ty-toast" class="ty-toast" role="status" hidden></div>
      </section>`;
    bindEvents();
    renderStatsOnly();
    saveState();
  }

  function renderCompanyTab(branch, flow) {
    const level = currentLevel();
    const missions = [
      { title: 'Rescata el restaurante', done: branch.restored, text: branch.restored ? 'El Bistró Bloque ya volvió a abrir.' : 'Paga la reparación inicial para abrir las puertas.' },
      { title: 'Llega al nivel 2', done: level >= 2, text: level >= 2 ? 'La empresa ya ganó experiencia.' : 'Alcanza $400 en ventas acumuladas.' },
      { title: 'Abre una cafetería', done: Boolean(branchById('cafe')), text: branchById('cafe') ? 'Café Esquina forma parte de la empresa.' : 'Alcanza nivel 2, vende $1,600 y reúne $2,200.' },
      { title: 'Construye una cadena', done: state.branches.length >= 3, text: state.branches.length >= 3 ? 'Ya operas varias sucursales.' : 'Desbloquea más tipos de negocio en Expansión.' }
    ];
    const opened = state.branches.filter((item) => item.restored && item.open).length;
    return `<div class="ty-company-overview">
      <section class="ty-missions"><div class="ty-section-title"><div><span class="ty-eyebrow">PRÓXIMOS OBJETIVOS</span><h2>Construye tu cadena</h2></div><span class="ty-mission-count">${missions.filter((item) => item.done).length}/${missions.length}</span></div>${missions.map((item) => `<article class="ty-mission ${item.done ? 'is-done' : ''}"><span class="ty-mission-mark">${item.done ? '✓' : '·'}</span><div><b>${item.title}</b><span>${item.text}</span></div></article>`).join('')}</section>
      <section class="ty-quick-stats"><div class="ty-section-title"><div><span class="ty-eyebrow">RESUMEN DE HOY</span><h2>Así va la empresa</h2></div></div><div class="ty-mini-stat"><span>Locales abiertos</span><b>${opened} / ${Object.keys(BRANCHES).length}</b></div><div class="ty-mini-stat"><span>Ingresos brutos por minuto</span><b>${money(flow.gross)}</b></div><div class="ty-mini-stat"><span>Gastos por minuto</span><b>${money(flow.expenses)}</b></div><div class="ty-mini-stat"><span>Pedidos atendidos</span><b>${Math.floor(state.lifetimeSales).toLocaleString('es-ES')}</b></div><div class="ty-mini-stat"><span>Reputación del negocio</span><b>${state.reputation} pts</b></div></section>
    </div>`;
  }

  function bindEvents() {
    host.querySelectorAll('[data-action]').forEach((button) => {
      button.addEventListener('click', () => {
        const { action, id, kind, role, tab } = button.dataset;
        if (action === 'repair') purchaseRepair();
        if (action === 'upgrade') buyUpgrade(id, kind);
        if (action === 'hire') hire(id, role);
        if (action === 'open-branch') openBranch(id);
        if (action === 'business-upgrade') improveBusiness(id);
        if (action === 'toggle') toggleBranch(id);
        if (action === 'select') { selectedBranch = id; activeTab = 'empresa'; render(); }
        if (action === 'tab') { activeTab = tab; render(); }
        if (action === 'dismiss-report') { offlineReport = null; render(); }
        if (action === 'reset') resetGame();
      });
    });
  }

  function resetGame() {
    if (!window.confirm('¿Borrar todo el progreso de Bloque Bistró y volver a empezar? Esta acción no se puede deshacer.')) return;
    localStorage.removeItem(STORAGE_KEY);
    state = freshState();
    selectedBranch = 'bistro';
    activeTab = 'empresa';
    offlineReport = null;
    addJournal('Comenzaste una nueva empresa desde cero.');
    saveState();
    render();
    toast('Partida nueva: tu primer local te espera.');
  }

  function formatDuration(milliseconds) {
    const minutes = Math.floor(milliseconds / 60000);
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    const remaining = minutes % 60;
    return remaining ? `${hours} h ${remaining} min` : `${hours} h`;
  }

  function init() {
    host.classList.add('tycoon-container');
    if (!state.journal.length && !state.branches[0].restored) addJournal('Te entregaron un restaurante abandonado con $760 de capital inicial.');
    saveState();
    render();
    if (offlineReport) {
      const report = offlineReport;
      window.setTimeout(() => {
        if (document.getElementById('ty-game')) toast(`Ganancia sin conexión: ${money(report.net)}.`, 'ok');
      }, 50);
    }
    window.setInterval(tick, 1000);
    window.addEventListener('beforeunload', saveState);
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveState(); });
  }

  init();
})(); 
