/* Guild Board's site. No framework and no build step. It lets the Board's widgets fly in, turns the page and its pictures from one look to
   the other, shows a ranking to play with (made up: it changes nothing), changes the picture of the app's pages, and reads GitHub's public API
   once, in the visitor's own browser, for the latest release, whose version, size and SHA-256 it shows. The read sends nothing of the visitor's. */
'use strict';

var RELEASES = 'QL1STY/guild-board'; // the code's own repository holds the releases since 2.0.1
var SOURCE = 'QL1STY/guild-board';
var SETUP = /^Guild[ .]Board[ .]Setup(?:[ .](.*))?\.exe$/i;

/**
 * What a release from GitHub's API says about its installer, or null when it says nothing a visitor can rely on: the setup
 * asset's name, its size and its SHA-256 (the asset's `digest`), and the version. Each part GitHub did not give is null, never
 * a guess, so that the page shows no number rather than a wrong one.
 */
function releaseFacts(release) {
  if (!release || typeof release !== 'object' || !Array.isArray(release.assets)) return null;
  var asset = null;
  for (var i = 0; i < release.assets.length; i += 1) {
    var one = release.assets[i];
    if (one && typeof one.name === 'string' && SETUP.test(one.name)) { asset = one; break; }
  }
  if (!asset) return null;
  var named = SETUP.exec(asset.name)[1] || '';
  var tag = typeof release.tag_name === 'string' ? /^v?(\d+\.\d+\.\d+(?:[-+.][0-9A-Za-z.-]+)?)$/.exec(release.tag_name) : null;
  var version = /^\d+\.\d+\.\d+(?:[-+.][0-9A-Za-z.-]+)?$/.test(named) ? named : tag ? tag[1] : null;
  var bytes = typeof asset.size === 'number' && asset.size > 0 ? asset.size : null;
  var digest = typeof asset.digest === 'string' ? /^sha256:([0-9a-f]{64})$/i.exec(asset.digest) : null;
  return {
    name: asset.name,
    version: version,
    size: bytes === null ? null : Math.round(bytes / 1048576) + ' MB',
    sha256: digest ? digest[1].toLowerCase() : null,
    verify: 'gh attestation verify "' + asset.name + '" -R ' + SOURCE,
  };
}

/** The ranking to play with: each player's best with the team in hundreds of DPS, and their extra copies, the highest first. All made up. */
var DOTS = '5848,17 5690,15 5511,13 5485,13 5379,12 5370,15 5157,11 5141,14 5124,15 5110,15 5050,14 5033,12 4960,11 4935,15 4912,14 4876,11 4863,13 4815,8 4808,8 4807,12 4797,12 4780,9 4764,8 4718,8 4706,8 4702,12 4653,8 4643,10 4634,8 4537,11 4526,7 4503,10 4494,6 4463,9 4398,7 4386,9 4373,11 4324,10 4318,5 4312,9 4279,6 4271,6 4267,10 4250,8 4208,5 4207,5 4197,5 4193,4 4182,6 4164,6 4133,6 4120,9 4106,4 4098,6 4096,5 4089,7 4067,4 4062,4 4032,5 4010,5 4005,5 3999,7 3994,3 3970,4 3965,7 3965,5 3957,7 3957,6 3956,3 3930,4 3923,2 3921,3 3917,6 3915,8 3911,5 3907,7 3902,2 3899,2 3876,4 3873,2 3855,5 3843,5 3836,4 3833,6 3802,6 3787,1 3787,3 3777,1 3771,1 3762,2 3735,2 3731,2 3727,5 3722,2 3720,5 3699,4 3683,2 3677,2 3668,2 3665,1 3663,4 3639,3 3636,0 3635,3 3627,0 3617,1 3615,0 3608,3 3606,2 3595,4 3590,1 3587,2 3570,1 3563,3 3556,1 3551,3 3547,5 3539,5 3536,0 3534,0 3533,1 3532,1 3526,1 3517,0 3513,3 3499,0 3495,0 3492,1 3484,0 3474,0 3471,4 3469,6 3453,3 3447,4 3444,2 3431,1 3427,0 3427,4 3426,3 3422,0 3402,3 3395,2 3389,2 3387,2 3380,4 3377,1 3376,2 3368,2 3367,2 3366,0 3349,3 3342,1 3342,1 3322,1 3309,0 3305,0 3296,0 3281,3 3278,3 3276,1 3259,3 3256,1 3251,1 3250,2 3245,2 3244,3 3234,3 3232,0 3232,0 3231,3 3209,0 3208,2 3207,0 3206,1 3197,3 3192,0 3191,3 3189,1 3162,2 3155,1 3143,0 3133,1 3132,1 3125,1 3106,1 3096,0 3095,1 3087,0 3075,2 3071,0 3060,1 3060,0 3051,0 3046,0 3039,0 3011,0 3007,1 3005,0 2985,0 2980,1 2966,0 2961,1 2944,0 2943,1 2922,1 2916,0 2910,0 2877,0 2803,0 2801,0 2800,0 2764,0'.split(' ').map(function (one) { return one.split(',').map(Number); });
/** Which of them is the visitor's, and her DPS to the last digit. */
var YOU = 131;
var YOUR_DPS = 346910;

/**
 * The ranking among those with at most `most` extra copies: how many they are, the visitor's place among them (null where she has more
 * copies herself), and which of DOTS they are.
 */
function ranked(most) {
  var kept = [];
  DOTS.forEach(function (one, at) { if (one[1] <= most) kept.push(at); });
  var place = kept.indexOf(YOU);
  return { players: kept.length, place: place < 0 ? null : place + 1, kept: kept };
}

/**
 * Where each kept dot stands in a chart `width` wide: across by DPS, in narrow columns stacked from the axis at `foot`, the fewest extra
 * copies lowest, as the app's own chart has them. `slot` is a dot's room.
 */
function stacked(kept, width, foot, slot) {
  var values = kept.map(function (at) { return DOTS[at][0]; });
  var low = Math.min.apply(null, values) * 0.97, high = Math.max.apply(null, values) * 1.02;
  var across = function (value) { return slot + ((width - 2 * slot) * (value - low)) / (high - low); };
  var column = function (at) { return Math.floor(across(DOTS[at][0]) / slot); };
  var heights = {}, places = {};
  kept.slice().sort(function (a, b) { return DOTS[a][1] - DOTS[b][1]; }).forEach(function (at) {
    var c = column(at);
    heights[c] = (heights[c] || 0) + 1;
    places[at] = { x: (c + 0.5) * slot, y: foot - slot * (heights[c] - 0.5) };
  });
  var step = (high - low) / 9 > 250 ? 500 : 250, ticks = [];
  for (var value = Math.ceil(low / step) * step; value < high; value += step) ticks.push({ x: across(value), text: value / 10 + 'K' });
  return { places: places, ticks: ticks };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { releaseFacts: releaseFacts, ranked: ranked, stacked: stacked };

if (typeof document !== 'undefined') (function () {
  var root = document.documentElement;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');
  function all(selector) { return Array.prototype.slice.call(document.querySelectorAll(selector)); }
  function show(selector, text) {
    all(selector).forEach(function (node) {
      if (text !== undefined) node.textContent = text;
      node.hidden = false;
    });
  }

  // The latest release, from GitHub's public API. The buttons already point to the releases page and work without this;
  // when the request fails, nothing here changes and the page shows no version, size or hash.
  function fillRelease(facts) {
    if (!facts) return;
    if (facts.size) show('[data-release="size-facts"]', ', ' + facts.size);
    if (facts.version) all('[data-release-label]').forEach(function (node) { node.textContent = 'Download Guild Board ' + facts.version; });
    all('[data-release="verify"]').forEach(function (node) { node.textContent = facts.verify; });
    if (facts.sha256) {
      all('[data-release="sha"]').forEach(function (node) { node.textContent = facts.sha256; });
      show('[data-release="hash"]');
    }
  }
  if (typeof fetch === 'function') {
    var wait = typeof AbortController === 'function' ? new AbortController() : null;
    var giveUp = wait ? setTimeout(function () { wait.abort(); }, 8000) : 0;
    fetch('https://api.github.com/repos/' + RELEASES + '/releases/latest', wait ? { signal: wait.signal } : {})
      .then(function (answer) { return answer.ok ? answer.json() : null; })
      .then(function (release) { fillRelease(releaseFacts(release)); })
      .catch(function () { /* the link works; the page shows no number */ })
      .then(function () { clearTimeout(giveUp); });
  }


  /* ------------------------------------------------------------------------------------------- the pictures, in both looks */
  var look = 'slate';
  var ALT = {
    simulator: 'The Characters page, with a changed artifact that hits 4.3 percent harder',
    pulls: 'The Pulls page: the banners running now, the pity of each and what the savings buy',
    ledger: 'The Ledger: the primogems of the month as a line, where they came from and where they went',
    achievements: 'The Achievements page, with those still to be done',
    results: 'The Results page: a team among all players, a dot each',
    year: 'The Year page: the year as Wrapped',
    overlay: 'The overlay open over a dimmed Snezhnaya: Resin and expeditions on the left, what comes next on the right',
  };
  /** The name of a page's picture in a look; the overlay, taken over the game, has one. */
  function named(page, inLook) { return 'shots/' + (page === 'overlay' ? page : page + '-' + (inLook || look)); }
  function dress(image, page, inLook) {
    var name = named(page, inLook);
    if (page === 'team') image.src = name + '.webp';
    else {
      image.srcset = name + '-half.webp 1230w, ' + name + '-mid.webp 1640w, ' + name + '.webp 2460w';
      image.src = name + '-half.webp';
    }
  }
  /** The picture, once it can be drawn at once; one that does not come is not waited for. */
  function ready(image) { return image.decode ? image.decode().catch(function () {}) : Promise.resolve(); }
  function pictured(page, sizes, inLook) {
    var image = new Image();
    image.sizes = sizes;
    dress(image, page, inLook);
    return image;
  }

  /* ------------------------------------------------------------------------------------------- the Board puts itself together */
  var stage = document.getElementById('stage');
  var empty = document.getElementById('stage-empty');
  var full = null;
  // Each widget's place in the picture, in hundredths of it (left, top, width, height), as `npm run screens:site` prints them, and from
  // where it comes, in widths of the picture.
  var PIECES = [
    [10.37, 8.79, 21.55, 21.34, -14, -12], [32.65, 8.79, 32.7, 21.34, -3, -20], [66.08, 8.79, 32.7, 21.34, 14, -12],
    [10.37, 31.38, 66.13, 43.93, -20, 6], [77.23, 31.38, 21.55, 43.93, 20, 2],
    [10.37, 76.57, 21.55, 21.34, -14, 18], [32.65, 76.57, 21.55, 21.34, -5, 24], [54.94, 76.57, 21.55, 21.34, 5, 24], [77.23, 76.57, 21.55, 21.34, 14, 18],
  ];
  function lay() {
    full.className = 'over';
    full.alt = 'The Board: Resin, expeditions, a commission streak, a calendar of banners and events, pity, savings and friends';
    stage.appendChild(full);
  }
  function build() {
    if (still.matches || !stage.animate) return lay();
    var width = stage.clientWidth;
    var landed = PIECES.map(function (p, at) {
      var piece = document.createElement('div'), part = full.cloneNode();
      piece.className = 'piece';
      piece.style.left = p[0] + '%';
      piece.style.top = p[1] + '%';
      piece.style.width = p[2] + '%';
      piece.style.height = p[3] + '%';
      part.alt = '';
      part.style.width = 10000 / p[2] + '%';
      part.style.height = 10000 / p[3] + '%';
      part.style.left = (-100 * p[0]) / p[2] + '%';
      part.style.top = (-100 * p[1]) / p[3] + '%';
      piece.appendChild(part);
      stage.appendChild(piece);
      var from = 'translate(' + (p[4] * width) / 100 + 'px, ' + (p[5] * width) / 100 + 'px) scale(1.12)';
      return piece.animate([{ transform: from, opacity: 0 }, { opacity: 1, offset: 0.45 }, { transform: 'none', opacity: 1 }], {
        duration: 1050, delay: 60 * at, easing: 'cubic-bezier(.2, .85, .25, 1)', fill: 'both',
      }).finished;
    });
    Promise.all(landed).then(function () {
      lay();
      requestAnimationFrame(function () { all('.piece').forEach(function (piece) { piece.remove(); }); });
    });
  }
  full = pictured('board', empty.sizes);
  Promise.all([ready(empty), ready(full)]).then(build);

  /* ------------------------------------------------------------------------------------------- Slate or Parchment */
  var turns = all('[data-look-is]');
  var turning = false;
  function wear(next) {
    look = next;
    root.dataset.look = next;
    document.querySelector('meta[name="theme-color"]').content = next === 'slate' ? '#2C333F' : '#EBE2CF';
    turns.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.lookIs === next ? 'true' : 'false'); });
    dress(empty, 'board-empty');
    dress(full, 'board');
    dress(document.querySelector('.team'), 'team');
    dress(document.getElementById('shot'), shown);
  }
  turns.forEach(function (button) {
    button.addEventListener('click', function (event) {
      var next = button.dataset.lookIs;
      if (turning || next === look) return;
      turning = true;
      var box = button.getBoundingClientRect(), x = event.clientX || box.left + box.width / 2, y = event.clientY || box.top + box.height / 2;
      // What is on screen comes first, so that the new look is whole as it spreads; a slow line is waited for a moment, not for ever.
      var needed = [pictured('board', empty.sizes, next), pictured(shown, document.getElementById('shot').sizes, next)].map(ready);
      Promise.race([Promise.all(needed), new Promise(function (go) { setTimeout(go, 1200); })]).then(function () {
        if (still.matches || !document.startViewTransition) {
          wear(next);
          turning = false;
          return;
        }
        var turn = document.startViewTransition(function () { wear(next); });
        turn.ready.then(function () {
          var far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
          root.animate({ clipPath: ['circle(0 at ' + x + 'px ' + y + 'px)', 'circle(' + far + 'px at ' + x + 'px ' + y + 'px)'] }, {
            duration: 700, easing: 'cubic-bezier(.45, 0, .2, 1)', pseudoElement: '::view-transition-new(root)',
          });
        }).catch(function () {});
        turn.finished.catch(function () {}).then(function () { turning = false; });
      });
    });
  });

  /* ------------------------------------------------------------------------------------------- the ranking */
  var svg = document.getElementById('swarm');
  var dps = document.getElementById('dps');
  var placeText = document.getElementById('place');
  var most = 99, seen = false, circles = [];
  function part(name, className) {
    var one = document.createElementNS('http://www.w3.org/2000/svg', name);
    if (className) one.setAttribute('class', className);
    return one;
  }
  var axis = part('line', 'axis'), stem = part('line', 'stem'), name = part('text', 'you-name'), ticks = part('g');
  svg.append(axis, ticks);
  DOTS.forEach(function (one, at) {
    var dot = part('circle', at === YOU ? 'you' : one[1] === 0 ? 't0' : one[1] <= 3 ? 't1' : one[1] <= 8 ? 't2' : 't3');
    dot.style.opacity = 0;
    circles.push(dot);
    if (at !== YOU) svg.append(dot);
  });
  svg.append(stem, circles[YOU], name);
  name.textContent = 'You';
  stem.style.opacity = name.style.opacity = 0; // until the visitor's dot has fallen
  function said(count) { return count === 1 ? '1 player' : count + ' players'; }
  function draw(first) {
    var width = svg.clientWidth, height = svg.clientHeight, foot = height - 30, slot = Math.max(5.4, Math.min(width / 58, 13));
    var now = ranked(most), at = stacked(now.kept, width, foot, slot), you = at.places[YOU];
    axis.setAttribute('x1', 0);
    axis.setAttribute('x2', width);
    axis.setAttribute('y1', foot + 1);
    axis.setAttribute('y2', foot + 1);
    circles.forEach(function (dot, index) {
      var to = at.places[index];
      dot.setAttribute('r', index === YOU ? slot * 0.72 : slot * 0.43);
      // The visitor's falls last; the others come in from the left to the right.
      dot.style.transitionDelay = still.matches ? '0s' : index === YOU ? (first ? '1.35s' : '.12s') : (first ? (to ? to.x / width : 0) * 0.8 : 0) + 's';
      dot.style.opacity = to ? 1 : 0;
      dot.style.transform = to ? 'translate(' + to.x + 'px, ' + to.y + 'px)' : 'translate(' + (dot.dataset.x || 0) + 'px, ' + (foot + 26) + 'px)';
      if (to) dot.dataset.x = to.x;
    });
    stem.setAttribute('y1', 24);
    stem.setAttribute('y2', foot);
    [stem, name].forEach(function (one) {
      one.style.transitionDelay = first && !still.matches ? '1.9s' : '0s';
      one.style.opacity = you ? 1 : 0;
      if (you) one.style.transform = 'translateX(' + you.x + 'px)';
    });
    name.setAttribute('y', 16);
    ticks.textContent = '';
    at.ticks.forEach(function (tick) {
      if (tick.x < 20 || tick.x > width - 20) return;
      var text = part('text');
      text.setAttribute('x', tick.x);
      text.setAttribute('y', height - 6);
      text.textContent = tick.text;
      ticks.append(text);
    });
    placeText.textContent = now.place === null ? 'You have 6 extra copies, so you are not among these ' + said(now.players) : '#' + now.place + ' of ' + said(now.players);
  }
  function start() {
    seen = true;
    var width = svg.clientWidth;
    circles.forEach(function (dot, at) { // above their places, before they fall
      dot.style.transform = 'translate(' + ((DOTS[at][0] - 2700) / 3200) * width + 'px, -40px)';
    });
    svg.getBoundingClientRect(); // so that they have been there
    draw(true);
    document.getElementById('keys').classList.add('go');
    if (still.matches) return;
    var began = performance.now();
    requestAnimationFrame(function count(t) {
      var k = Math.min(1, Math.max(0, (t - began) / 1500));
      dps.textContent = Math.round(YOUR_DPS * (1 - Math.pow(1 - k, 3))).toLocaleString('en-US');
      if (k < 1) requestAnimationFrame(count);
    });
  }
  if (typeof IntersectionObserver === 'function') {
    var watch = new IntersectionObserver(function (entries) {
      if (!entries.some(function (one) { return one.isIntersecting; })) return;
      watch.disconnect();
      start();
    }, { threshold: 0.35 });
    watch.observe(document.getElementById('chart'));
  } else start();
  var wide = 0;
  window.addEventListener('resize', function () {
    if (!seen || svg.clientWidth === wide) return;
    wide = svg.clientWidth;
    draw(false);
  });
  var choices = all('#copies button');
  function choose(button) {
    choices.forEach(function (one) {
      one.setAttribute('aria-checked', one === button ? 'true' : 'false');
      one.tabIndex = one === button ? 0 : -1;
    });
    most = Number(button.dataset.most);
    draw(false);
  }
  moved(choices, choose);
  choices.forEach(function (one) { one.addEventListener('click', function () { choose(one); }); });

  document.getElementById('copy').addEventListener('click', function (event) {
    var button = event.currentTarget;
    if (!navigator.clipboard) return;
    navigator.clipboard.writeText(document.getElementById('guid').textContent).then(function () {
      button.textContent = 'Copied';
      setTimeout(function () { button.textContent = 'Copy'; }, 1600);
    }, function () {});
  });

  /* ------------------------------------------------------------------------------------------- the pages of the app */
  var shown = 'simulator';
  var pane = document.getElementById('shot-panel');
  var tabs = all('.tab');
  function select(tab) {
    tabs.forEach(function (one) {
      one.setAttribute('aria-selected', one === tab ? 'true' : 'false');
      one.tabIndex = one === tab ? 0 : -1;
    });
    if (tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    pane.setAttribute('aria-labelledby', tab.id);
    var page = tab.dataset.page, old = document.getElementById('shot');
    if (page === shown) return;
    shown = page;
    var next = pictured(page, old.sizes);
    next.alt = ALT[page];
    next.width = 2460;
    next.height = 1500;
    ready(next).then(function () {
      if (shown !== page) return; // another was chosen meanwhile
      var before = document.getElementById('shot');
      before.removeAttribute('id');
      next.id = 'shot';
      dress(next, page); // the look may have been turned meanwhile
      pane.appendChild(next);
      pane.scrollLeft = 0;
      function gone() { all('#shot-panel img:not(#shot)').forEach(function (one) { one.remove(); }); }
      if (still.matches || !next.animate) return gone();
      next.animate([{ clipPath: 'inset(0 100% 0 0)', transform: 'translateX(-24px)' }, { clipPath: 'inset(0 0 0 0)', transform: 'none' }], { duration: 620, easing: 'cubic-bezier(.45, 0, .2, 1)' })
        .finished.then(gone, gone);
    });
  }
  moved(tabs, select);
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () { select(tab); });
    // The picture is asked for as the pointer comes near, and is there at the press.
    tab.addEventListener('pointerenter', function () { pictured(tab.dataset.page, document.getElementById('shot').sizes); }, { once: true });
  });

  /** The arrow keys, Home and End move among `buttons`, and choose the one they come to. */
  function moved(buttons, to) {
    buttons.forEach(function (button, at) {
      button.addEventListener('keydown', function (event) {
        var next = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? at + 1
          : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? at - 1
          : event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : null;
        if (next === null) return;
        event.preventDefault();
        var one = buttons[(next + buttons.length) % buttons.length];
        one.focus();
        to(one);
      });
    });
  }

  // The question about checking the file opens when a link to it is followed.
  function openAnswer() {
    var target = location.hash ? document.getElementById(location.hash.slice(1)) : null;
    if (target && target.tagName === 'DETAILS') target.open = true;
  }
  window.addEventListener('hashchange', openAnswer);
  openAnswer();
})();
