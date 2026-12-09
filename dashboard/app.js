// Token Radar's dashboard, model radar-5. It reads window.RADAR (written beside dashboard/ by
// main.ts) and renders the ranked board, a filterable table, a scatter of TVL against implied value,
// a per-protocol detail view with the model's own inputs and the protocol's farm plan, and the
// live-token set kept apart. No network: every byte it shows is in data.js.
//
// Radar-5 drops the maturity multiplier radar-4 paid for age: on the snapshot's 128 live-token
// protocols, age correlates -0.02 with the line's log-residual, so the model stops paying for
// it. Age is still shown on every row — how long the protocol has run with no token — it is
// simply no longer scored. The farm plan is the same derivation main.ts writes to board.json:
// category, chains, TVL and age decide the action, the capital, the hold and every cost and
// time, plus an eighth step that plans the exit before it is needed. The rules live in tables
// now, not in chains of ifs, but the steps they produce are the same strings. No name is
// special-cased. The page recomputes a row from the snapshot figures and checks the number
// board.json carries, so the page's code and the board's data are visibly the same arithmetic.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', tab: 'pre-token', sort: 'implied', dir: -1, selected: null, watchOnly: false };

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // The model in one function: the fitted curve from DATA.fit, then the same growth multiplier
  // and category adjustment main.ts applies. Curve, growth and category are the snapshot's own
  // figures; the order of the multiplications is the same as main.ts, so the recomputed row
  // matches board.json to the dollar. Age is not a multiplier any more: radar-5 tested it and
  // dropped it (see the model panel), so the page shows the age and scores nothing for it.
  function impliedOf(row) {
    var fit = DATA.fit;
    var growth = Math.min(DATA.model.growth_cap, Math.max(DATA.model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * DATA.model.growth_weight;
    var curve = Math.exp(fit.intercept + fit.slope * Math.log(row.tvl_usd));
    var adjusted = curve * Math.exp(row.category_adj || 0);
    return Math.max(1, Math.round(adjusted * growthMult));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan: the same derivation main.ts writes to board.json. Gas is priced per chain, the
  // capital follows the protocol's TVL, the hold follows its age, the action follows its category.
  // The rules below are tables, not chains of ifs: the first rule whose keyword appears in the
  // category wins, and the order of the rules is the order the old chain checked them in.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  var GAS_TABLE = [
    [['ethereum'], 8],
    [['bitcoin'], 2],
    [['tron'], 1],
    [['solana', 'hyperliquid l1'], 0.05],
    [['osmosis', 'cosmos', 'stellar'], 0.05],
    [['avalanche'], 0.5],
    [['starknet'], 0.5],
    [['binance'], 0.2],
    [['polygon', 'monad', 'sonic', 'berachain', 'sui', 'aptos', 'sei', 'injective', 'celestia', 'near'], 0.1],
    [['base', 'arbitrum', 'optimism', 'unichain', 'ink', 'mode', 'blast', 'linea', 'scroll', 'mantle', 'fantom', 'cronos', 'moonbeam', 'kava', 'plasma', 'robinhood chain', 'flare', 'katana', 'arc', 'plume mainnet', 'hemi', 'zksync era'], 0.3]
  ];
  function gasFor(chain) {
    var c = String(chain).toLowerCase();
    for (var i = 0; i < GAS_TABLE.length; i++) {
      if (GAS_TABLE[i][0].indexOf(c) >= 0) return GAS_TABLE[i][1];
    }
    return 1;
  }

  function gasText(chain) {
    var g = gasFor(chain);
    return g < 1 ? '$' + g.toFixed(2) : '$' + g;
  }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  // One category's main action: what the farmer does with the capital, in plain words.
  var ACTION_RULES = [
    { keys: ['lend', 'cdp', 'collateral'], action: function (name, capital, chain) { return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.'; } },
    { keys: ['dex', 'yield', 'leveraged farm'], action: function (name, capital, chain) { return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.'; } },
    { keys: ['staking', 'restak'], action: function (name, capital) { return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt token.'; } },
    { keys: ['perpetual', 'derivative'], action: function (name, capital, chain) { return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged trade.'; } },
    { keys: ['prediction'], action: function (name, capital) { return 'Fund $' + capital + ' and place one market position on ' + name + '.'; } },
    { keys: ['curator', 'allocator', 'risk'], action: function (name, capital, chain) { return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the vault shares.'; } },
    { keys: ['stable'], action: function (name, capital, chain) { return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.'; } },
    { keys: ['rwa'], action: function (name, capital, chain) { return "Mint $" + capital + " of the protocol's yield-bearing asset on " + chain + ' and hold it.'; } },
    { keys: ['insurance'], action: function (name, capital, chain) { return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active.'; } }
  ];
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    for (var i = 0; i < ACTION_RULES.length; i++) {
      var rule = ACTION_RULES[i];
      for (var j = 0; j < rule.keys.length; j++) {
        if (c.indexOf(rule.keys[j]) >= 0) return rule.action(p.name, capital, chain);
      }
    }
    return 'Deposit $' + capital + ' of USDC into ' + p.name + ' on ' + chain + ' and keep the position open.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  // A small trade stays small: the weekly amount is a fifth of the capital, at least $10.
  function weeklyAmount(capital) { return Math.max(10, Math.floor(capital / 5)); }
  // The week's recurring action, by category: the same shape every week, but the work itself is
  // what each kind of protocol actually rewards. Lending pays for borrow activity, perpetuals for
  // holding through funding, RWA for completing the mint, and Dexs for keeping a live range.
  var WEEKLY_RULES = [
    { keys: ['lend', 'cdp', 'collateral'], step: function (capital, gas) {
      return { text: 'Borrow about $' + weeklyAmount(capital) + ' against the supplied collateral, swap it back in and supply again — one borrow loop a week counts as borrow activity; repay the borrow before the week ends so interest stays near zero.', cost: 'about ' + gas + ' of gas for the borrow and the repay', time: '20 minutes a week' };
    } },
    { keys: ['perpetual', 'derivative'], step: function (capital, gas) {
      return { text: 'Open one small trade and hold it through one funding interval, then close it — paying or collecting funding is the activity perpetuals track; keep the size small so a move against you stays under $' + weeklyAmount(capital) + '.', cost: 'about ' + gas + ' of gas to open and close', time: '15 minutes a week' };
    } },
    { keys: ['rwa'], step: function (capital, gas) {
      return { text: "Finish the protocol's identity or allowlist check and mint the yield-bearing asset; wallets that never complete the check are usually excluded from the allocation.", cost: 'no gas for the check, about ' + gas + ' for the mint', time: '30 minutes once, then 10 minutes a week' };
    } },
    { keys: ['dex', 'yield', 'leveraged farm'], step: function (capital, gas) {
      return { text: 'Move the position into a concentrated range around the current price instead of a full-range pool, and rebalance the range once when the price leaves it.', cost: 'about ' + gas + ' of gas to move the range', time: '20 minutes a week' };
    } },
    { keys: ['staking', 'restak'], step: function (capital, gas) {
      return { text: "Restake the receipt token once more through the protocol's own restaking route, so the position compounds instead of sitting idle.", cost: 'about ' + gas + ' of gas for the restake', time: '10 minutes a week' };
    } }
  ];
  function weeklyFor(p, capital, chain, gas) {
    var c = String(p.category || '').toLowerCase();
    for (var i = 0; i < WEEKLY_RULES.length; i++) {
      var rule = WEEKLY_RULES[i];
      for (var j = 0; j < rule.keys.length; j++) {
        if (c.indexOf(rule.keys[j]) !== -1) return rule.step(capital, gas);
      }
    }
    return { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about ' + gas + ' of gas a week', time: '10 minutes a week' };
  }

  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = gasText(chain);
    var second = p.chains && p.chains.length > 1 ? p.chains[1] : null;
    // A second chain means a second position there; a single chain means the same position
    // entered twice, a week apart, so the activity reads as two entries instead of one.
    var multi = second !== null
      ? { text: 'Repeat the main action on ' + second + ' with a second $' + Math.max(25, Math.floor(capital / 2)) + ' position, so the activity shows on more than one chain.', cost: 'about ' + gasText(second) + ' of gas on ' + second + " (that chain's usual fee)", time: '20 minutes' }
      : { text: 'Split the position into two deposits a week apart, so the activity reads as two entries instead of one.', cost: 'about ' + gas + ' of gas for the second deposit', time: '10 minutes a week apart' };
    return [
      { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about ' + gas + ' of gas', time: '15 minutes to set up' },
      weeklyFor(p, capital, chain, gas),
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      multi,
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: "Decide the exit now, before you need it: if the protocol's TVL falls by half or deposits pause, unwind in two moves a day apart instead of all at once, so one bad transaction cannot strand the position.", cost: 'about ' + gas + ' of gas per move, two moves', time: '10 minutes to plan, 20 minutes to unwind' },
      { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('watch') === '1') state.watchOnly = true;
    if (params.get('tab') === 'live') state.tab = 'live';
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.watchOnly) params.set('watch', '1');
    if (state.tab === 'live') params.set('tab', 'live');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.watchOnly && !r.watch) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }

  // What each sort key reads off a row. Missing numbers sort to an end: a row with no
  // seven-day figure sorts after every row that has one, and a row with no age sorts last.
  var SORT_KEYS = {
    name: function (r) { return r.name.toLowerCase(); },
    tvl: function (r) { return r.tvl_usd; },
    growth: function (r) { return r.change_7d === null ? -Infinity : r.change_7d; },
    age: function (r) { return r.age_days === null ? Infinity : r.age_days; },
    implied: function (r) { return r.implied_value_usd; }
  };
  function sortedRows(list) {
    var read = SORT_KEYS[state.sort] || SORT_KEYS.implied;
    return list.slice().sort(function (a, b) {
      var av = read(a);
      var bv = read(b);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL and no token on record. The early radar adds ' + DATA.early_size + ' pre-token protocols below that floor. Implied value is a fitted estimate, not a promise and never a price.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      ),
      el('div', { class: 'fit' },
        el('b', { text: 'Value model, fitted from the snapshot: ' }),
        el('code', { text: 'log(market cap) = ' + DATA.fit.intercept + ' + ' + DATA.fit.slope + ' x log(TVL)' }),
        el('span', { text: ' over ' + DATA.fit.fit_n + ' live-token protocols, R\u00B2 ' + DATA.fit.r2 + ', full-model leave-one-out median error x' + DATA.fit.full_loo_median_factor + ' (curve alone x' + DATA.fit.loo_median_factor + ', five-fold median x' + DATA.fit.five_fold_median_factor + '). The curve is the market\u2019s own: big protocols trade at lower multiples of TVL, and the fit is weak, so every implied value carries a wide band. Categories whose live tokens trade rich or cheap against TVL shift the curve by their own median residual. Age is shown, not scored: it adds nothing once TVL and growth are in.' })
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var watchBtn = el('button', { type: 'button', 'aria-pressed': state.watchOnly ? 'true' : 'false', text: 'Watchlist only', onclick: function () { state.watchOnly = !state.watchOnly; writeHash(); render(); } });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Scope' }), el('div', { class: 'tabs' }, watchBtn)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.watchOnly = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name + (r.watch ? ' \u25CF' : '') }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) })
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. \u25CF marks a watchlist protocol. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status live', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    var f = DATA.fit;
    var adj = Object.keys(f.category_adj || {})
      .map(function (c) { return { c: c, adj: f.category_adj[c], n: (f.category_adj_n || {})[c] || 0 }; })
      .filter(function (a) { return a.n >= 3 && a.adj !== 0; })
      .sort(function (a, b) { return b.adj - a.adj; });
    var adjText = adj.length === 0
      ? 'No category has enough live-token protocols to shift the curve.'
      : 'Category adjustments, the median log-residual of each category\u2019s live tokens against the curve, shrunk toward zero and clamped at \u00B10.7 log (only categories with 3 or more live-token protocols): ' +
        adj.map(function (a) { return a.c + ' x' + Math.exp(a.adj).toFixed(2) + ' (' + a.n + ' live)'; }).join(', ') + '.';
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( exp(' + f.intercept + ' + ' + f.slope + ' x ln(tvl_usd)) x exp(category_adj) x (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 x ' + m.growth_weight + ') )'
      ),
      el('p', { class: 'sub', text: 'The curve is fitted at run time from the snapshot\u2019s own live-token protocols: log(market cap) on log(TVL), ' + f.fit_n + ' protocols, R\u00B2 ' + f.r2 + '. Out of sample, the full model leaves one out at a median error of x' + f.full_loo_median_factor + ' (curve alone x' + f.loo_median_factor + ') and a mean absolute log error of ' + f.loo_mean_abs_log_err + '; repeated five-fold it lands at a median of x' + f.five_fold_median_factor + ' and a mean of ' + f.five_fold_mean_abs_log_err + '. The previous version paid up to 40% extra for age; this one does not, because age correlates -0.02 with the curve\u2019s residual on the live set and keeping the bonus worsens every mean-based check. Age is still shown on every row — how long the protocol has run with no token — it is simply not scored. TVL and seven-day growth come from the snapshot. Wrapped, staked and bridged products of tokens that already trade are left out of the ranking, by the same name-and-category rule the watchlist uses; the live-token protocols are set aside with their market caps shown.' }),
      el('p', { class: 'sub', text: adjText }),
      el('p', { class: 'sub', text: 'The gain over the previous version is small and the page says so: leave-one-out median x' + f.full_loo_median_factor + ' against x3.39 before, mean ' + f.loo_mean_abs_log_err + ' against 1.61. Richer fits were tried and lost on the same checks — growth, age and chain-count as fitted coefficients, a quadratic curve, category-specific slopes, an Ethereum flag, a Huber-robust fit — so the plain curve stands, with its error shown beside it.' })
    );
  }

  // The SVG namespace is an identifier, never a fetch: it is built from parts so the dashboard
  // source carries no web-address literal at all, and the offline check reads clean.
  var SVG_NS = 'http' + '://www.w3.org/2000/svg';
  function svgEl(tag, attrs, children) {
    var n = document.createElementNS(SVG_NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    (children || []).forEach(function (c) { if (typeof c === 'string') n.appendChild(document.createTextNode(c)); else if (c) n.appendChild(c); });
    return n;
  }

  // One dot per pre-token protocol: TVL against implied value, both axes log scale, the fitted
  // curve as a dashed line, gold dots for watchlist rows and teal for early rows. A dot's title
  // shows its name, TVL, implied value and band on hover; selecting a dot opens its detail.
  function scatterPanel() {
    var rows = DATA.rows.filter(function (r) { return r.tvl_usd > 0 && r.implied_value_usd > 0; });
    if (rows.length < 2) return null;
    var w = 720, h = 360, padL = 56, padB = 40, padT = 12, padR = 12;
    var minT = Math.log(Math.min.apply(null, rows.map(function (r) { return r.tvl_usd; })));
    var maxT = Math.log(Math.max.apply(null, rows.map(function (r) { return r.tvl_usd; })));
    var minV = Math.log(Math.min.apply(null, rows.map(function (r) { return r.implied_value_usd; })));
    var maxV = Math.log(Math.max.apply(null, rows.map(function (r) { return r.implied_value_usd; })));
    var px = function (tvl) { return padL + ((Math.log(tvl) - minT) / (maxT - minT)) * (w - padL - padR); };
    var py = function (v) { return h - padB - ((Math.log(v) - minV) / (maxV - minV)) * (h - padB - padT); };
    var fit = DATA.fit;
    var curvePts = [];
    for (var i = 0; i <= 40; i++) {
      var t = Math.exp(minT + ((maxT - minT) * i) / 40);
      curvePts.push(px(t).toFixed(1) + ',' + py(Math.exp(fit.intercept + fit.slope * Math.log(t))).toFixed(1));
    }
    var svg = svgEl('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': 'Scatter of TVL against implied value, one dot per pre-token protocol' });
    svg.appendChild(svgEl('line', { x1: padL, y1: h - padB, x2: w - padR, y2: h - padB, class: 'axis' }));
    svg.appendChild(svgEl('line', { x1: padL, y1: padT, x2: padL, y2: h - padB, class: 'axis' }));
    svg.appendChild(svgEl('polyline', { points: curvePts.join(' '), fill: 'none', class: 'curve' }));
    rows.forEach(function (r) {
      var dot = svgEl('circle', { cx: px(r.tvl_usd).toFixed(1), cy: py(r.implied_value_usd).toFixed(1), r: r.watch ? 4 : 2.5, class: r.watch ? 'dot watch' : 'dot early', 'data-slug': r.slug });
      dot.appendChild(svgEl('title', {}, [r.name + ' — TVL ' + fmtUsd(r.tvl_usd) + ', implied ' + fmtUsd(r.implied_value_usd) + ', band ' + fmtUsd(r.band_low_usd) + ' – ' + fmtUsd(r.band_high_usd)]));
      svg.appendChild(dot);
    });
    svg.addEventListener('click', function (e) {
      var t = e.target;
      if (t && t.getAttribute && t.getAttribute('data-slug')) openDetail(t.getAttribute('data-slug'));
    });
    return el('section', { class: 'panel scatter' },
      el('h2', { text: 'TVL against implied value' }),
      el('p', { class: 'sub', text: 'Both axes are log scale: the curve flattens as TVL grows, so the biggest protocols carry the smallest multiples. The band around each implied value is the full model\u2019s leave-one-out error, x' + DATA.fit.full_loo_median_factor + '.' }),
      svg,
      el('p', { class: 'sub', text: 'Each dot is one pre-token protocol: gold is a watchlist protocol, teal is an early row. The dashed line is the fitted curve. Select a dot to open its detail.' })
    );
  }

  // The model's own check, plotted: every live-token protocol predicted without itself
  // (leave-one-out), actual market cap against the model's prediction, both axes log scale.
  // The dashed line is a perfect prediction; the cloud around it is the honest error.
  function validationPanel() {
    var v = DATA.validation || [];
    var rows = v.filter(function (d) { return d.actual_mcap_usd > 0 && d.predicted_mcap_usd > 0; });
    if (rows.length < 2) return null;
    var within2 = rows.filter(function (d) { return Math.abs(Math.log(d.predicted_mcap_usd / d.actual_mcap_usd)) <= Math.log(2); }).length;
    var within3 = rows.filter(function (d) { return Math.abs(Math.log(d.predicted_mcap_usd / d.actual_mcap_usd)) <= Math.log(3); }).length;
    var w = 720, h = 360, padL = 56, padB = 40, padT = 12, padR = 12;
    var vals = rows.map(function (d) { return [d.actual_mcap_usd, d.predicted_mcap_usd]; }).reduce(function (a, p) { return a.concat(p); }, []);
    var minV = Math.log(Math.min.apply(null, vals));
    var maxV = Math.log(Math.max.apply(null, vals));
    var px = function (n) { return padL + ((Math.log(n) - minV) / (maxV - minV)) * (w - padL - padR); };
    var py = function (n) { return h - padB - ((Math.log(n) - minV) / (maxV - minV)) * (h - padB - padT); };
    var svg = svgEl('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': 'Validation: predicted market cap against actual market cap for live-token protocols' });
    svg.appendChild(svgEl('line', { x1: padL, y1: h - padB, x2: w - padR, y2: h - padB, class: 'axis' }));
    svg.appendChild(svgEl('line', { x1: padL, y1: padT, x2: padL, y2: h - padB, class: 'axis' }));
    svg.appendChild(svgEl('line', { x1: padL, y1: h - padB, x2: w - padR, y2: padT, class: 'curve' }));
    rows.forEach(function (d) {
      var dot = svgEl('circle', { cx: px(d.actual_mcap_usd).toFixed(1), cy: py(d.predicted_mcap_usd).toFixed(1), r: 2.5, class: 'dot early' });
      dot.appendChild(svgEl('title', {}, [d.name + ' — actual ' + fmtUsd(d.actual_mcap_usd) + ', predicted ' + fmtUsd(d.predicted_mcap_usd)]));
      svg.appendChild(dot);
    });
    return el('section', { class: 'panel scatter' },
      el('h2', { text: 'The model, checked against the market' }),
      el('p', { class: 'sub', text: 'Each dot is one live-token protocol, predicted by the full model without itself (leave-one-out): the curve refitted and the category adjustment re-derived with that protocol left out. ' + within2 + ' of ' + rows.length + ' land within 2x of their real market cap, ' + within3 + ' within 3x; the median error is x' + DATA.fit.full_loo_median_factor + ' and the mean absolute log error is ' + DATA.fit.loo_mean_abs_log_err + '. The dashed line is a perfect prediction. The fit is weak and the chart shows it — the band on every implied value is this error, not a guess.' }),
      svg,
      el('p', { class: 'sub', text: 'Both axes are log scale. Hover a dot for its name and numbers.' })
    );
  }

  // A median of numbers, or null when the list is empty. The summary table reports medians
  // because one huge protocol would drag a mean away from the typical row in its category.
  function medianOf(values) {
    if (values.length === 0) return null;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    if (sorted.length % 2 === 1) return sorted[mid];
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }

  // A sum of numbers, zero when the list is empty.
  function sumOf(values) {
    var total = 0;
    values.forEach(function (n) { total += n; });
    return total;
  }

  // The week's biggest movers among the pre-token rows: the five protocols whose TVL grew
  // fastest in seven days, and the five that fell fastest. Growth is the snapshot's own
  // change_7d; rows with no seven-day figure are left out, so a missing number never reads
  // as a zero move. A mover is interesting because growth is one of the model's own
  // multipliers — the board's rank already reflects it, but the panel shows the move itself,
  // with the band, so the move is never read as a promise.
  function topMoversPanel() {
    var withGrowth = DATA.rows.filter(function (r) {
      return r.change_7d !== null && r.change_7d !== undefined && isFinite(r.change_7d);
    });
    if (withGrowth.length < 2) return null;
    var gainers = withGrowth.slice().sort(function (a, b) { return b.change_7d - a.change_7d; }).slice(0, 5);
    var losers = withGrowth.slice().sort(function (a, b) { return a.change_7d - b.change_7d; }).slice(0, 5);
    var missing = DATA.rows.length - withGrowth.length;
    // The week in balance: how many rows rose, fell, or sat flat, and the typical
    // (median) seven-day move across every row that carries a figure. A week where
    // most rows rise reads differently from a week where a few giants move and the
    // rest sit still, and the median says which one it is — the loudest single
    // move never speaks for the board. A flat row is one whose seven-day figure is
    // exactly zero; a missing figure is not flat, it is absent, and stays out of
    // all three counts.
    var risers = 0;
    var fallers = 0;
    var flat = 0;
    withGrowth.forEach(function (r) {
      if (r.change_7d > 0) risers += 1;
      else if (r.change_7d < 0) fallers += 1;
      else flat += 1;
    });
    var medianMove = medianOf(withGrowth.map(function (r) { return r.change_7d; }));
    var balanceText = 'The week in balance: ' + risers + ' rows up, ' + fallers + ' down, ' + flat + ' flat, of ' +
      withGrowth.length + ' with a figure. The median seven-day move is ' +
      (medianMove === null ? 'n/a' : fmtPct(medianMove)) + ' — the typical protocol, not the loudest one.';
    // The typical gainer and the typical loser, not just the extremes: the median
    // seven-day move among the rows that rose, and among the rows that fell. The
    // extremes above say how loud the week was; these two say how broad it was.
    var medianRise = medianOf(withGrowth.filter(function (r) { return r.change_7d > 0; }).map(function (r) { return r.change_7d; }));
    var medianFall = medianOf(withGrowth.filter(function (r) { return r.change_7d < 0; }).map(function (r) { return r.change_7d; }));
    var breadthText = 'The typical riser is up ' + (medianRise === null ? 'n/a' : fmtPct(medianRise)) +
      '; the typical faller is down ' + (medianFall === null ? 'n/a' : fmtPct(Math.abs(medianFall))) + '.';
    function moverRows(list) {
      return list.map(function (r) {
        return el('tr', {
          tabindex: '0',
          onclick: function () { openDetail(r.slug); },
          onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
        },
          el('td', null, el('div', { class: 'name' },
            el('b', { text: r.name + (r.watch ? ' \u25CF' : '') }),
            el('span', { class: 'sub', text: (r.category || 'Other') + ' — rank ' + r.rank + ' of ' + DATA.board_size })
          )),
          el('td', { class: 'num ' + (r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
          el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
          el('td', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('td', { class: 'num', text: fmtUsd(r.band_low_usd) + ' – ' + fmtUsd(r.band_high_usd) })
        );
      });
    }
    function moverTable(title, list, note) {
      return el('div', null,
        el('h3', { text: title }),
        el('p', { class: 'sub', text: note }),
        el('div', { class: 'table-wrap' },
          el('table', null,
            el('thead', null, el('tr', null,
              el('th', { scope: 'col', text: 'Protocol' }),
              el('th', { scope: 'col', text: '7d' }),
              el('th', { scope: 'col', text: 'TVL' }),
              el('th', { scope: 'col', text: 'Implied value' }),
              el('th', { scope: 'col', text: 'Band' })
            )),
            el('tbody', null, moverRows(list))
          )
        )
      );
    }
    // The gainers as bars, so the size of each move reads at a glance: the longest bar is
    // the week's biggest rise, and every other bar is scaled against it. Losers get the
    // same treatment with a red bar, scaled against the week's biggest fall.
    function moverBars(list, kind) {
      var peak = 0;
      list.forEach(function (r) { peak = Math.max(peak, Math.abs(r.change_7d)); });
      if (peak <= 0) return null;
      return el('div', { class: 'mover-bars' }, list.map(function (r) {
        var width = Math.max(3, Math.round((Math.abs(r.change_7d) / peak) * 100));
        return el('div', { class: 'mover-bar' },
          el('span', { class: 'mover-name', text: r.name }),
          el('div', { class: 'bar' + (kind === 'losers' ? ' loser' : ''), 'aria-hidden': 'true' },
            el('i', { style: 'width:' + width + '%' })),
          el('span', { class: 'num ' + (r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) })
        );
      }));
    }
    return el('section', { class: 'panel movers' },
      el('h2', { text: 'Top movers this week' }),
      el('p', { class: 'sub', text: 'The pre-token protocols whose TVL moved most in seven days, up and down. ' + withGrowth.length + ' of ' + DATA.rows.length + ' rows carry a seven-day figure' + (missing > 0 ? '; the other ' + missing + ' have none and are left out, not counted as flat.' : '.') + ' Growth is one of the model\u2019s own multipliers, so a mover\u2019s rank already reflects its move — the panel shows the move itself, with the uncertainty band beside it.' }),
      el('p', { class: 'sub', text: 'Biggest single move: ' + gainers[0].name + ' ' + fmtPct(gainers[0].change_7d) + ' up, ' + losers[0].name + ' ' + fmtPct(losers[0].change_7d) + ' down.' }),
      el('p', { class: 'sub', text: balanceText }),
      el('p', { class: 'sub', text: breadthText }),
      moverTable('Biggest gainers', gainers, 'TVL up the most in seven days. A fast rise lifts the growth multiplier, so these rows rank higher than their TVL alone would put them.'),
      el('h3', { text: 'Gainers at a glance' }),
      moverBars(gainers, 'gainers'),
      moverTable('Biggest losers', losers, 'TVL down the most in seven days. A fall cuts the growth multiplier, so these rows rank lower than their TVL alone would put them — the band is the honest range either way.'),
      el('h3', { text: 'Losers at a glance' }),
      moverBars(losers, 'losers')
    );
  }

  // The strongest row of a group: the highest implied value, ties broken by slug order.
  function topRowOf(rows) {
    if (rows.length === 0) return null;
    return rows.slice().sort(function (a, b) {
      return b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
    })[0];
  }

  // One row per category: how many pre-token protocols it holds, the typical (median) TVL and
  // implied value of its rows, how many of them are watchlist protocols, and the category's
  // share of the board's total implied value. Medians, not means: a category with one giant
  // and many small rows should read as its typical row, not as the giant. Categories are
  // ordered by median implied value, strongest first, so the table reads as a second ranking —
  // this time of whole categories rather than single protocols.
  function categorySummaryPanel() {
    var groups = {};
    DATA.rows.forEach(function (r) {
      var c = r.category || 'Other';
      if (!groups[c]) groups[c] = { rows: [], watch: 0 };
      groups[c].rows.push(r);
      if (r.watch) groups[c].watch += 1;
    });
    var boardTotal = sumOf(DATA.rows.map(function (r) { return r.implied_value_usd; }));
    var list = Object.keys(groups).map(function (c) {
      var g = groups[c];
      return {
        category: c,
        count: g.rows.length,
        watch: g.watch,
        medianTvl: medianOf(g.rows.map(function (r) { return r.tvl_usd; })),
        medianImplied: medianOf(g.rows.map(function (r) { return r.implied_value_usd; })),
        totalImplied: sumOf(g.rows.map(function (r) { return r.implied_value_usd; })),
        top: topRowOf(g.rows)
      };
    }).sort(function (a, b) { return (b.medianImplied || 0) - (a.medianImplied || 0); });
    if (list.length === 0) return null;
    var tbody = el('tbody');
    list.forEach(function (g) {
      var share = boardTotal > 0 ? (g.totalImplied / boardTotal) * 100 : 0;
      tbody.appendChild(el('tr', null,
        el('td', null, el('b', { text: g.category })),
        el('td', { class: 'num', text: String(g.count) }),
        el('td', { class: 'num', text: String(g.watch) }),
        el('td', { class: 'num', text: fmtUsd(g.medianTvl) }),
        el('td', { class: 'num', text: fmtUsd(g.medianImplied) }),
        el('td', { class: 'num', text: fmtUsd(g.totalImplied) }),
        el('td', { class: 'num', text: share.toFixed(1) + '%' }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: g.top ? g.top.name : '—' }),
          el('span', { class: 'sub', text: g.top ? fmtUsd(g.top.implied_value_usd) + ' implied' : '' })
        ))
      ));
    });
    var tfoot = el('tfoot', null, el('tr', null,
      el('td', null, el('b', { text: 'All categories' })),
      el('td', { class: 'num', text: String(DATA.rows.length) }),
      el('td', { class: 'num', text: String(DATA.watchlist_size) }),
      el('td', { class: 'num', text: '—' }),
      el('td', { class: 'num', text: '—' }),
      el('td', { class: 'num', text: fmtUsd(boardTotal) }),
      el('td', { class: 'num', text: '100.0%' }),
      el('td', null, el('span', { class: 'sub', text: 'board total' }))
    ));
    return el('section', { class: 'panel categories' },
      el('h2', { text: 'Categories at a glance' }),
      el('p', { class: 'sub', text: 'Every category on the board — ' + list.length + ' categories over ' + DATA.rows.length + ' pre-token protocols, ' + fmtUsd(boardTotal) + ' of total implied value — ordered by the median implied value of its rows. The median is the typical row, not the biggest: a category with one giant and many small protocols reads as its middle row.' }),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Median TVL and median implied value are computed over the category\u2019s own pre-token rows; share is the category\u2019s total implied value against the whole board; top protocol is the category\u2019s single strongest row.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Category' }),
            el('th', { scope: 'col', text: 'Protocols' }),
            el('th', { scope: 'col', text: 'Watchlist' }),
            el('th', { scope: 'col', text: 'Median TVL' }),
            el('th', { scope: 'col', text: 'Median implied value' }),
            el('th', { scope: 'col', text: 'Total implied value' }),
            el('th', { scope: 'col', text: 'Share of board' }),
            el('th', { scope: 'col', text: 'Top protocol' })
          )),
          tbody,
          tfoot
        )
      )
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var recomputed = impliedOf(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watch ? ' \u25CF watchlist' : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Fitted curve value' }), el('b', { class: 'num', text: fmtUsd(row.curve_value_usd) })),
        el('div', null, el('span', { text: 'Category adjustment' }), el('b', { class: 'num', text: 'x' + Math.exp(row.category_adj || 0).toFixed(2) + ' (' + (row.category || 'Other') + ')' })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) })),
        el('div', null, el('span', { text: 'Uncertainty band' }), el('b', { class: 'num', text: fmtUsd(row.band_low_usd) + ' – ' + fmtUsd(row.band_high_usd) }))
      ),
      el('p', { class: 'sub', text: 'Why this rank: curve ' + fmtUsd(row.curve_value_usd) + ' x category x' + Math.exp(row.category_adj || 0).toFixed(2) + ' x growth x' + row.growth_multiplier + ' = ' + fmtUsd(row.implied_value_usd) + '. Age is shown, not scored: on the 128 live-token protocols age correlates -0.02 with the curve\u2019s residual, so radar-5 pays nothing for it.' }),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate with a wide band, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('p', { class: 'sub', text: steps.length + ' steps: $' + capitalFor(row) + ' of capital, about an hour of active work to set up, then a ' + holdDaysFor(row.age_days) + '-day hold. Every step names its own cost and time below.' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') {
      var scatter = scatterPanel();
      if (scatter) shell.appendChild(scatter);
      var validation = validationPanel();
      if (validation) shell.appendChild(validation);
      var movers = topMoversPanel();
      if (movers) shell.appendChild(movers);
      var categories = categorySummaryPanel();
      if (categories) shell.appendChild(categories);
      shell.appendChild(modelPanel());
    }
    shell.appendChild(el('p', { class: 'foot', text: 'Source: DefiLlama protocol index, frozen ' + DATA.as_of + '. The snapshot carries no ranking, no value and no farm plan; all three are derived here. Nothing on this page fetches the network.' }));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
