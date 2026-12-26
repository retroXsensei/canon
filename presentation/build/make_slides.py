"""Writes slides.html: the one source for both the HTML deck and the PowerPoint file.
Every visible object carries data-pptx (rect | text | image | table | wire). data-in marks an entrance; class fx marks animation-only parts."""
import json, html
D = json.load(open('../data/deck-data.json', encoding='utf8'))
HEX = {'GAME': '#b5e04f', 'MOVIE': '#ff8a5c', 'TV': '#4cc8f4'}
CLS = {'GAME': 'game', 'MOVIE': 'movie', 'TV': 'tv'}
SP_H = [20, 25, 17, 23, 19, 26, 21, 18, 24, 26, 20, 22, 17, 24]
N = 14
out = []


class S:
    def __init__(s, n, title, lights, name):
        s.n, s.title, s.name, s.b, s.wires, s.notes = n, title, name, [], [], ''
        s.b.append(f'<img class="bg" data-pptx="image" data-role="bg" alt="" src="img/bg{n:02d}.jpg">')
        s.lights = lights

    def _at(s, kind, x, y, w, h, c, st, attr, inner='', tag='div'):
        size = f'left:{x}px;top:{y}px;' + (f'width:{w}px;' if w else '') + (f'height:{h}px;' if h else '')
        s.b.append(f'<{tag} class="a {c}" data-pptx="{kind}" style="{size}{st}" {attr}>{inner}</{tag}>')

    def R(s, x, y, w, h, c='', st='', attr='data-in'):
        s._at('rect', x, y, w, h, c, st, attr)

    def T(s, x, y, w, t, c='', fs=None, st='', attr='data-in'):
        s._at('text', x, y, w, None, c + ('' if w else ' nw'), (f'font-size:{fs}px;' if fs else '') + st, attr, t)

    def H(s, t, w=1168):
        s._at('text', 56, 30, w, None, 'title', '', 'data-in="title"', t, 'h1')

    def I(s, x, y, w, h, src, alt, st='', attr='data-in', c=''):
        s.b.append(f'<img class="a img {c}" data-pptx="image" alt="{html.escape(alt)}" src="img/{src}" style="left:{x}px;top:{y}px;width:{w}px;height:{h}px;{st}" {attr}>')

    def W(s, d, col='#3b4351', sw=2, head='', attr='data-in="draw"', dash=''):
        """A wire: absolute M/L/C path, exported as a native editable freeform with a real arrowhead."""
        s.b.append(f'<svg class="w" viewBox="0 0 1280 720"><path data-pptx="wire" d="{d}" stroke="{col}" stroke-width="{sw}" data-head="{head}" {f"stroke-dasharray={dash!r}" if dash else ""} {attr}{" marker-end=" + chr(34) + "url(#h" + col[1:] + ")" + chr(34) if head else ""}/></svg>')

    def fx(s, inner, c='', st=''):
        s.b.append(f'<div class="a fx {c}" aria-hidden="true" data-qa-ignore style="{st}">{inner}</div>')

    def done(s):
        s.R(56, 694, 1168, 2, 'shelf', 'background-color:#2a303b;', '')
        s.R(56, 694, round(1168 * s.n / N), 2, 'shelf-on', 'background-color:#b9bfc8;', '')
        s.I(56, 670, 18, 18, 'logo.png', 'Canon logo', '', '')
        s.T(80, 669, None, 'Canon', 'ink2 m5', 14, '', '')
        for i in range(N):
            on = i == s.n - 1
            h = SP_H[i] + (6 if on else 0)
            s.R(902 + i * 15, 694 - h, 11, h, 'spine' + (' on' if on else ''), f'background-color:{list(HEX.values())[i % 3]};border-radius:1px;opacity:{1 if on else .42};', f'data-go="{i}"')
        s.T(1144, 669, 80, f'{s.n} / {N}', 'mono ink2 r', 14, '', '')
        return f'<section class="slide" id="s{s.n}" data-name="{s.name}" data-lights="{s.lights}">\n' + '\n'.join(s.b) + f'\n<aside class="notes" hidden>{s.notes}</aside>\n</section>'


def add(s): out.append(s.done())
def P(k): return f'{k}.jpg'


# ── 1 Title ────────────────────────────────────────────────────────────────
s = S(1, 'Canon', 'g:-60,560,520,.34;m:1010,40,420,.26;t:1240,640,520,.34', 'title')
wall = [['game-274755', 'game-3990', 'game-324997', 'game-9767'], ['movie-545611', 'movie-335984', 'movie-693134', 'movie-76341'], ['tv-126308', 'tv-94605', 'tv-83867', 'tv-157239']]
for ci, col in enumerate(wall):
    typ = ['GAME', 'MOVIE', 'TV'][ci]
    s.b.append(f'<div class="a col" data-col="{ci}" style="left:{736 + ci * 184}px;top:{[-150, -60, -190][ci]}px;width:168px;height:1100px;transform:rotate(-7deg);transform-origin:50% 50%">')
    for i, k in enumerate(col):
        s.b.append(f'<img class="a img" data-pptx="image" alt="{k} poster" src="img/{k}.jpg" style="left:0;top:{i * 268}px;width:168px;height:252px;border-radius:10px;border:2px solid {HEX[typ]}66">')
    s.b.append('</div>')
s.R(690, 560, 590, 160, '', 'background-image:linear-gradient(180deg, rgba(14,16,20,0) 0%, rgba(14,16,20,1) 78%);', '')
s.T(50, 92, None, 'Canon', 'm5', 164, 'line-height:1;letter-spacing:-9px;', 'data-in="title"')
s.T(56, 286, None, 'One shelf for every <span class="game">game</span>, <span class="movie">film</span> and <span class="tv">series</span>', 'm5', 32, 'letter-spacing:-.8px;')
s.T(56, 346, 560, 'A web app that logs, rates and compares all three media in one account.', 'ink2', 20)
for i, (n, r) in enumerate([('Muhammad Zair Khan', 'F2025CS029'), ('Muhammad Asad Ahsan', 'F2025CS016'), ('Rayan Ul Haq', 'F2025CS026'), ('Momin Raza', 'F2025CS005')]):
    x, y = 56 + (i % 2) * 290, 446 + (i // 2) * 62
    s.T(x, y, 270, n, 'm5', 20)
    s.T(x, y + 27, 270, r, 'mono mut', 16)
s.T(56, 590, 640, 'Web Technologies, BS Computer Science, 3rd Semester. Instructor: Mr. Daniyal Baig<br>NASTP Institute of Information Technology (NIIT), Lahore', 'ink2', 16, 'line-height:1.5;')
s.notes = '''Good morning. We are four students and this is Canon, our Web Technologies project. Canon is one account for the games you play, the films you watch and the series you follow.
Lime means game, orange means film, cyan means series. That colour code runs through the app, so I use it in every diagram here.
I will show how it is built, spend the most time on the local AI, and then run it live.
Likely question: Who did what? Answer: name your own part first and be ready to open that file.'''
add(s)

# ── 2 Hook ─────────────────────────────────────────────────────────────────
s = S(2, '', 'g:200,220,380,.22;m:640,220,380,.2;t:1080,220,380,.22', 'hook')
s.H('Three apps keep three diaries. Canon keeps one shelf.')
G = {'GAME': ['game-3990', 'game-3328', 'game-9767', 'game-274755'], 'MOVIE': ['movie-76341', 'movie-335984', 'movie-496243', 'movie-872585'], 'TV': ['tv-60059', 'tv-94605', 'tv-83867', 'tv-126308']}
APP = {'GAME': ('Backloggd', 'games'), 'MOVIE': ('Letterboxd', 'films'), 'TV': ('Serializd', 'TV')}
pos = {}
for gi, t in enumerate(['GAME', 'MOVIE', 'TV']):
    gx = 56 + gi * 416
    for i, k in enumerate(G[t]):
        x = gx + i * 86
        pos[k] = (x, 122, t)
        s.I(x, 122, 78, 117, P(k), f'{k} poster', 'border-radius:5px;opacity:.55;')
    s.R(gx, 241, 336, 4, '', f'background-color:{HEX[t]};border-radius:2px;')
    s.T(gx, 253, 336, f'{APP[t][0]} <span class="{CLS[t]}">{APP[t][1]}</span>', 'm5', 20)
s.T(56, 302, 1168, 'Three accounts, three partial histories. None of them can answer “what did I finish this year?”', 'ink2', 20)
order = ['game-3990', 'game-3328', 'movie-76341', 'tv-60059', 'game-9767', 'movie-335984', 'movie-496243', 'game-274755', 'tv-94605', 'tv-83867', 'movie-872585', 'tv-126308']
for i, k in enumerate(order):
    x0, y0, t = pos[k]
    x = 56 + i * 98
    s.I(x, 372, 90, 135, P(k), f'{k} poster', 'border-radius:6px;', f'data-fly="{x0},{y0},78,117"')
    s.R(x, 507, 90, 5, '', f'background-color:{HEX[t]};', '')
s.R(56, 512, 1168, 4, '', 'background-color:#eef0f3;border-radius:2px;', 'data-in="wipe"')
for i, (t, a, b) in enumerate([('GAME', '22 games', '406 hours played'), ('MOVIE', '12 films', '33 h 24 min watched'), ('TV', '9 series', '768 episodes watched')]):
    s.T(56 + i * 300, 534, 280, a, 'm5 ' + CLS[t], 32, 'letter-spacing:-.8px;line-height:1.2;')
    s.T(56 + i * 300, 576, 280, b, 'ink2', 18)
s.T(956, 540, 268, 'What the seeded <span class="mono" style="font-size:17px">demo</span> account has finished.', 'mut', 18)
s.notes = '''If you play games, watch films and follow series, you keep a diary in three places. Backloggd is for games, Letterboxd is for films, Serializd is for TV.
Each one is good at its own medium, but none of them can tell you what you finished this year.
Canon puts all of it on one shelf. These totals are from our demo account: 22 games, 12 films and 9 series finished.
Likely question: Why not import from those apps? Answer: V1 does not import. It exports your own log as CSV or JSON, so your data is never locked in.'''
add(s)

# ── 3 Log → franchise ──────────────────────────────────────────────────────
s = S(3, '', 'g:120,160,420,.16;m:820,200,420,.26;t:1240,600,360,.12', 'franchise')
s.H('Log one film and the whole Witcher shelf moves: 20% to 27%')
pw, gap = 64, (1168 - 16 * 64) / 15
for i, (k, t, ti, y, st) in enumerate(D['witcher']):
    x = round(56 + i * (pw + gap), 1)
    new = k == 'movie-666243'
    lit = st == 'COMPLETED' or new
    s.I(x, 118, pw, 96, P(k), f'{ti} ({y})', f'border-radius:4px;opacity:{1 if lit else .36};' + ('outline:3px solid #ff8a5c;' if new else ''), 'data-in data-new' if new else 'data-in')
    s.R(x, 216, pw, 5, '', f'background-color:{HEX[t]};', '')
    if i in (0, 2, 4, 10, 11, 15): s.T(x - 4, 224, pw + 8, str(y), 'c mono ' + ('movie' if new else 'mut'), 14)
s.R(56, 221, 1168, 3, '', 'background-color:#eef0f3;', 'data-in="wipe"')
bw = (1010 - 14 * 4) / 15
for i in range(15):
    fill = '#b5e04f' if i < 3 else '#ff8a5c' if i == 3 else '#2a303b'
    s.R(round(56 + i * (bw + 4), 1), 266, round(bw, 1), 18, '', f'background-color:{fill};border-radius:3px;', 'data-in data-seg="4"' if i == 3 else 'data-in')
s.T(1084, 245, 140, '27%', 'm5 r', 46, 'line-height:1.2;letter-spacing:-1.5px;', 'data-in data-roll="20,27,%"')
s.T(56, 296, 1010, '4 of 15 released titles. <i style="font-style:normal" class="ink">The Witcher IV</i> (2028) stays out of the total until it ships.', 'ink2', 18)
s.I(56, 356, 392, 165, 'logmodal.jpg', 'Canon log form for The Witcher: Nightmare of the Wolf with Watched selected', 'border-radius:10px;border:1px solid #3b4351;')
s.T(56, 538, 392, 'The bar is counted from the logs on every read, so it cannot drift.', 'ink2', 18)
rows = [('Medium', 'Status words', 'Progress it stores'), ('Game', 'Backlog, Playing, Beaten, Shelved, Abandoned', 'Platform and hours'), ('Film', 'Watchlist, Watched, Walked out', 'Rewatches and the last date'), ('Series', 'Plan to watch, Watching, Completed, On hold, Dropped', 'Season and episode')]
tb = '<colgroup><col style="width:92px"><col style="width:346px"><col style="width:298px"></colgroup>'
for ri, r in enumerate(rows):
    if ri == 0: tb += '<tr style="height:40px">' + ''.join(f'<th style="font-size:16px;color:#8d94a0">{c}</th>' for c in r) + '</tr>'
    else:
        col = list(HEX.values())[ri - 1]
        tb += f'<tr style="height:80px"><td style="font-size:20px;font-weight:600;color:{col}">{r[0]}</td><td style="font-size:18px;color:#eef0f3">{r[1]}</td><td style="font-size:18px;color:#b9bfc8">{r[2]}</td></tr>'
s.b.append(f'<table class="a" data-pptx="table" data-in style="left:488px;top:348px;width:736px">{tb}</table>')
s.notes = '''This is the Witcher franchise in release order: 9 games, 4 films and 3 series. The lit posters are finished. Demo has beaten three games.
Now I log the anime film Nightmare of the Wolf as Watched. One document is written, and the bar moves from 3 of 15 to 4 of 15.
The form follows the medium. A game asks for hours, a film for rewatches, a series for season and episode. Behind the words there is one status set, so one query can count all three.
Likely question: How is the percentage computed? Answer: one indexed query on my logs for the ids in this hub, with no lookup stage. Upcoming titles are left out of the total.'''
add(s)

# ── 4 Request ──────────────────────────────────────────────────────────────
s = S(4, '', 'g:120,300,360,.14;m:640,260,420,.14;t:1180,280,380,.2', 'request')
s.H('One save passes six gates in Express before MongoDB writes it')
s.R(56, 116, 196, 236, 'glass')
s.T(74, 130, 164, 'React 19', 'm5', 22)
s.T(74, 164, 164, 'The form checks first, then sends:', 'ink2', 16)
s.T(74, 244, 164, 'PUT /api/logs/<br>movie-666243', 'mono gold', 15, 'line-height:1.5;')
s.R(300, 116, 692, 236, 'glass')
s.T(318, 130, 400, 'Express 5', 'm5', 22)
s.T(560, 134, 414, 'a failed gate answers in JSON', 'mut r', 16)
gates = [('Rate<br>limit', '429'), ('JSON<br>only', '415'), ('Body<br>≤ 100 kB', '413'), ('Session<br>cookie', '401'), ('Title<br>exists', '404'), ('Shared<br>rules', '422')]
for i, (n, c) in enumerate(gates):
    x = 318 + i * 111
    s.R(x, 176, 101, 156, 'node', '', f'data-in data-gate="{i}"')
    s.T(x, 188, 101, n, 'c m5', 16, 'line-height:1.25;')
    s.T(x, 290, 101, c, 'c mono danger', 20, 'line-height:1.3;')
s.R(1040, 116, 184, 236, 'glass')
s.T(1058, 130, 150, 'MongoDB', 'm5', 22)
s.T(1058, 164, 150, 'Upsert on the unique key', 'ink2', 16)
s.T(1058, 218, 160, '{ userId,<br>&nbsp; mediaId }', 'mono tv', 16, 'line-height:1.4;')
s.W('M 252 258 L 1038 258', '#f2c45a', 3, 'end', 'data-in="draw" id="w4go"')
s.W('M 1132 352 L 1132 392 L 154 392 L 154 354', '#7fc37a', 3, 'end', 'data-in="draw" id="w4back"')
s.R(500, 376, 292, 32, '', 'background-color:#0e1014;border:1px solid #7fc37a;border-radius:16px;')
s.T(500, 381, 292, '201 Created, then 200 on repeats', 'c ok', 16)
s.fx('', 'pkt', 'width:18px;height:18px;border-radius:9px;background:#f2c45a;box-shadow:0 0 18px #f2c45a')
s.R(56, 436, 560, 190, 'glass')
s.T(76, 450, 520, 'A real refusal: a film rated 11', 'ink2', 18)
s.T(76, 482, 530, '{ "error": {<br>&nbsp;&nbsp;"code": "VALIDATION_ERROR",<br>&nbsp;&nbsp;"details": { "fields": {<br>&nbsp;&nbsp;&nbsp;&nbsp;"rating": "Must be a whole number…"', 'mono', 18, 'line-height:1.6;')
s.T(656, 436, 568, 'Only Express calls other services:', 'ink2', 18)
for i, (a, b, col) in enumerate([('TMDB and RAWG', 'when an item is a week old', '#ff8a5c'), ('Ollama', 'the local AI', '#4cc8f4'), ('C++17 game engine', 'STACKBREAKER', '#b5e04f')]):
    y = 474 + i * 58
    s.W(f'M 664 {y + 21} L 706 {y + 21}', col, 2, 'end')
    s.T(720, y + 6, 190, a, 'm5', 18)
    s.T(906, y + 6, 318, b, 'ink2', 18)
s.R(662, 486, 3, 134, '', 'background-color:#8d94a0;border-radius:1px;')
s.notes = '''Follow the yellow line. The React form checks my input, then sends a PUT with the public key of the film.
In Express the order is fixed: rate limit, JSON only, body size, session, does the title exist, and the shared validation rules. Each gate has its own status code.
Then MongoDB upserts on the unique pair of user and media. The first save is 201, the same save again is 200. We measured a median of 5 milliseconds over 20 repeats.
The rules file, shared/validation.js, is imported by the form and by the route, so they cannot disagree.
Likely question: Why check twice? Answer: the browser check is for the user. The server check is the real one, because anyone can send a request without our form.
Likely question: What stops CSRF? Answer: a SameSite=Lax cookie, and gate two: an HTML form cannot send application/json.'''
add(s)

# ── 5 Data model ───────────────────────────────────────────────────────────
s = S(5, '', 'g:60,420,380,.14;m:640,340,420,.12;t:1220,260,420,.22', 'data')
s.H('Eight collections, and the indexes enforce the rules')
w = lambda d, c='#5a6474', h='', i='': s.W(d, c, 2, h, f'data-in="draw" {i}')
w('M 276 300 L 478 300', '#f2c45a', 'end', 'id="w5a"')
w('M 1004 300 L 802 300', '#f2c45a', 'end', 'id="w5b"')
w('M 166 226 L 166 160 L 478 160')
w('M 1114 206 L 1114 160 L 802 160')
w('M 166 374 L 166 446 L 478 446')
w('M 802 446 L 926 446 L 926 338 L 1002 338')
w('M 902 536 L 954 536 L 954 368 L 1002 368')
w('M 1114 394 L 1114 496')
def coll(x, y, ww, hh, name, line, count='', hot=False, attr=''):
    s.R(x, y, ww, hh, 'node', 'border-color:#f2c45a;' if hot else '', 'data-in ' + attr)
    s.T(x + 14, y + 9, ww - 28, name, 'mono m6' + (' gold' if hot else ''), 17)
    if count: s.T(x + ww - 74, y + 10, 60, count, 'mono r mut', 15)
    s.T(x + 14, y + 36, ww - 26, line, 'ink2', 16, 'line-height:1.32;')
coll(56, 226, 220, 148, 'users', 'Password hash is never selected by default.', '6')
coll(480, 122, 320, 76, 'reviews', 'One per user and title', '55')
coll(480, 226, 320, 148, 'logentries', '', '215', True)
for i, (a, b, t) in enumerate([('GameLog', 'hours', 'GAME'), ('MovieLog', 'rewatches', 'MOVIE'), ('TvLog', 'episodes', 'TV')]):
    s.R(494 + i * 99, 268, 93, 58, '', f'background-color:#161a21;border:1px solid {HEX[t]};border-radius:6px;')
    s.T(494 + i * 99, 273, 93, a, 'c m5 ' + CLS[t], 16)
    s.T(494 + i * 99, 297, 93, b, 'c ink2', 15)
s.T(494, 336, 296, 'one collection, three shapes', 'mut', 16)
coll(1004, 206, 220, 188, 'mediaitems', 'All three media, one collection.', '537')
s.T(1018, 292, 200, 'Public key:<br><span class="mono tv">movie-666243</span>', 'ink2', 16, 'line-height:1.4;')
coll(480, 408, 320, 76, 'customlists', 'Public or private', '4')
coll(1004, 498, 220, 76, 'scrapedsignals', 'Critic excerpts', '56')
coll(640, 498, 260, 76, 'franchisehubs', 'Titles in order', '25')
coll(56, 498, 290, 76, 'apicaches', 'Cached searches', '', False)
s.R(56, 590, 1168, 1, '', 'background-color:#3b4351;')
s.T(56, 604, 370, '<b class="gold" style="font-weight:600">Unique</b> user + title: one log each.', 'ink2', 18)
s.T(456, 604, 370, '<b class="gold" style="font-weight:600">Text</b> index: titles weigh 10, genres 2.', 'ink2', 18)
s.T(856, 604, 368, '<b class="gold" style="font-weight:600">TTL</b> index: old searches delete themselves.', 'ink2', 18)
s.R(366, 520, 180, 10, '', 'background-color:#2a303b;border-radius:5px;')
s.R(366, 520, 112, 10, '', 'background-color:#f2c45a;border-radius:5px;', 'data-in id="ttl"')
s.T(366, 536, 190, 'gone after 24 h', 'mut', 16)
s.notes = '''The centre is logentries. A log joins one user to one title. Games, films and series need different fields, so we use Mongoose discriminators: one collection, three validated shapes.
The yellow box carries the rule I would defend first: a unique index on user and media. Even two requests at the same moment cannot create two logs. The loser of the race retries as an update.
The text index powers search, and the TTL index clears our API cache with no cron job. The counts are from today's database.
A ninth collection, sessions, belongs to connect-mongo and expires after seven days.
Likely question: Why MongoDB and not SQL? Answer: three media with different fields but one shared query. In SQL that is nullable columns or a join per medium.
Likely question: Why hide the ObjectId? Answer: mediaKey is stable across a reseed and readable in a URL.'''
add(s)

# ── 6 Rating ───────────────────────────────────────────────────────────────
s = S(6, '', 'g:200,260,460,.2;m:900,560,360,.12;t:1240,160,300,.1', 'rating')
s.H('Two votes of 9.5 lose to forty votes of 8.6')
X = lambda v: 640 + (v - 6.5) / 3.5 * 584
for r, (nm, sub, real, R0, WR, y) in enumerate([('Game A', '2 ratings, average 9.5', 2, 9.5, 7.71, 120), ('Game B', '40 ratings, average 8.6', 40, 8.6, 8.42, 258)]):
    s.T(56, y, 480, f'{nm} <span class="ink2" style="font-size:18px;font-weight:400">{sub}</span>', 'm5', 24)
    for i in range(real + 5):
        dx, dy = 56 + (i % 23) * 23, y + 42 + (i // 23) * 24
        solid = i < real
        s.R(dx, dy, 17, 17, '', f'border-radius:50%;' + ('background-color:#f2c45a;' if solid else 'background-color:#1d222b;border:2px solid #8d94a0;'), 'data-in="pop"')
    ly = y + 52
    s.R(640, ly, 584, 3, '', 'background-color:#2a303b;')
    s.W(f'M {X(R0) - 12:.1f} {ly + 1} L {X(WR) + 16:.1f} {ly + 1}', '#f2c45a', 3, 'end')
    s.R(round(X(R0) - 9, 1), ly - 8, 18, 18, '', 'border-radius:50%;background-color:#0e1014;border:3px solid #b9bfc8;', 'data-in')
    s.T(round(X(R0) - 40, 1), ly + 14, 80, f'{R0}', 'c mono ink2', 18)
    s.R(round(X(WR) - 11, 1), ly - 10, 22, 22, '', 'border-radius:50%;background-color:#f2c45a;', f'data-in data-slide="{X(R0) - X(WR):.1f}"')
    s.T(round(X(WR) - 60, 1), ly - 46, 120, f'{WR}', 'c mono m6 gold', 26, 'line-height:1.2;')
s.R(round(X(7.0) - 1, 1), 128, 2, 232, '', 'background-color:#8d94a0;')
s.T(round(X(7.0) - 82, 1), 366, 166, 'prior mean 7.0', 'c ink2', 16)
s.T(56, 366, 480, 'Hollow dots are five pretend votes at the prior mean.', 'ink2', 18)
s.R(56, 414, 1168, 1, '', 'background-color:#3b4351;')
s.T(56, 432, 520, 'Weighted rating, from rankingEngine.js', 'ink2', 18)
s.T(56, 464, None, 'WR = <span class="gold">v/(v+5)</span> · R + 5/(v+5) · C', 'mono', 24)
s.T(56, 516, 510, 'v: number of ratings. R: their mean. C: the mean for that medium. Ranking needs 3 ratings.', 'ink2', 18)
s.T(640, 432, 260, 'C differs per medium today', 'ink2', 18)
for i, (n, v, t) in enumerate([('Games', 8.25, 'GAME'), ('Films', 7.21, 'MOVIE'), ('Series', 6.80, 'TV')]):
    y = 470 + i * 36
    s.T(640, y, 62, n, '', 18)
    s.R(706, y + 5, round(v / 10 * 170), 16, '', f'background-color:{HEX[t]};border-radius:3px;', 'data-in="grow"')
    s.T(712 + round(v / 10 * 170), y, 60, f'{v:.2f}', 'mono', 17)
s.T(964, 432, 260, 'Trending mixes in activity', 'ink2', 18)
for i, (n, p, c) in enumerate([('rating', 50, '#f2c45a'), ('activity', 30, '#b9bfc8'), ('recency', 20, '#8d94a0')]):
    y = 470 + i * 36
    s.T(964, y, 80, n, '', 18)
    s.R(1050, y + 5, round(p * 2.1), 16, '', f'background-color:{c};border-radius:3px;', 'data-in="grow"')
    s.T(1056 + round(p * 2.1), y, 60, f'{p}%', 'mono', 17)
s.T(640, 592, 584, 'Activity counts the last 30 days. Recency halves every 14.', 'ink2', 18)
s.notes = '''A plain average puts Game A on top: 9.5 beats 8.6. But only two people voted.
So every title starts with five pretend votes at the average for its medium. Those are the hollow dots. Two real votes barely move them, so A lands on 7.71. Forty real votes dominate them, so B stays at 8.42 and ranks higher.
I ran our own bayesian function with these inputs and got 7.714 and 8.422.
The mean is per medium, because people rate games higher than series in our data.
Likely question: Why five? Answer: it is the strength of the doubt. With five votes a title is half its own rating and half the prior. The API returns the constant with every leaderboard, so it is visible.
Likely question: How does trending avoid one viral title winning? Answer: activity is on a log scale, log of one plus e, divided by the log of one plus the maximum.'''
add(s)

# ── 7 Taste ────────────────────────────────────────────────────────────────
s = S(7, '', 'g:200,220,380,.18;m:520,520,360,.16;t:860,260,360,.16', 'taste')
s.H('demo and mira match 89%, measured on 23 shared ratings')
Y = lambda r: 440 - (r - 4) / 6 * 290
for r in (4, 6, 8, 10):
    s.R(92, round(Y(r)), 690, 1, '', 'background-color:#2a303b;', '')
    s.T(52, round(Y(r)) - 11, 30, str(r), 'mono mut r', 15, '', '')
x = 104
grp = {}
for t in ('GAME', 'MOVIE', 'TV'):
    ps = [p for p in D['pairs'] if p['type'] == t]
    x0 = x
    for p in ps:
        a, b = Y(p['a']), Y(p['b'])
        if p['a'] != p['b']: s.R(round(x + 7), round(min(a, b)), 4, round(abs(a - b)), '', f'background-color:{HEX[t]};opacity:.55;', 'data-in')
        s.R(round(x - 2), round(b - 11), 22, 22, '', f'border-radius:50%;background-color:#0e1014;border:3px solid {HEX[t]};', 'data-in="pop"')
        s.R(round(x + 3), round(a - 6), 12, 12, '', f'border-radius:50%;background-color:{HEX[t]};', 'data-in="pop"')
        if p['t'] == 'Blade Runner 2049': bx = x
        x += 28
    grp[t] = (x0, x)
    x += 24
for t, n, sc, k in (('GAME', 'Games', 91, 11), ('MOVIE', 'Films', 76, 7), ('TV', 'Series', 75, 5)):
    a, b = grp[t]
    s.T(a - 6, 462, max(b - a + 10, 150), f'{n} {sc}%', 'm5 ' + CLS[t], 22)
    s.T(a - 6, 491, 160, f'{k} shared', 'ink2', 16)
s.R(92, 118, 12, 12, '', 'border-radius:50%;background-color:#eef0f3;', '')
s.T(112, 112, 60, 'demo', 'ink2', 16)
s.R(180, 114, 20, 20, '', 'border-radius:50%;background-color:#0e1014;border:3px solid #eef0f3;', '')
s.T(208, 112, 60, 'mira', 'ink2', 16)
s.T(300, 112, 480, 'one column per title, rated out of 10', 'mut r', 16)
led = [('agreement', '0.870', '1 − gap ÷ 9, averaged'), ('confidence', '1.000', '23 shared, 10 is enough'), ('overlap', '0.507', '35 of 69 logged titles')]
for i, (a, b, c) in enumerate(led):
    y = 118 + i * 70
    s.T(852, y, 200, a, 'm5', 20)
    s.T(1084, y - 2, 140, b, 'mono r', 24)
    s.T(852, y + 28, 372, c, 'ink2', 17)
    s.R(852, y + 60, 372, 1, '', 'background-color:#2a303b;')
s.T(852, 336, 240, '85% agreement,<br>15% overlap', 'ink2', 18)
s.T(1064, 324, 160, '89%', 'm5 r', 64, 'line-height:1.1;letter-spacing:-2.5px;', 'data-in data-roll="50,89,%"')
s.T(852, 414, 372, 'Under three shared ratings: no score.', 'gold', 18)
s.R(56, 540, 1168, 1, '', 'background-color:#3b4351;')
for i, (a, b) in enumerate([('Reviews', 'One per title, with a spoiler flag. A like counts once.'), ('Lists', 'Mixed media, in your order. A private list answers 404.'), ('Profile', 'Charts, 12 months of activity, export as CSV or JSON.')]):
    s.T(56 + i * 400, 554, 368, a, 'm5', 20)
    s.T(56 + i * 400, 584, 368, b, 'ink2', 18)
s.notes = '''Each column is one title that both users rated. The filled dot is demo, the ring is mira. Where they touch, they agree.
Agreement is the average closeness, 0.87. Confidence is full, because they share 23 ratings and ten is enough. Overlap says how much of their shelves is the same: 35 of 69 titles.
The formula gives 88.9, shown as 89 percent.
Likely question: Films say 76 and series 75, so why is the total 89? Answer: confidence. With 7 shared films it is only 0.7, so that score is pulled toward 50. All 23 together reach full confidence.
Likely question: How is a like atomic? Answer: one updateOne. The filter says likedBy does not contain me, the update pushes me and adds one. A repeat matches nothing.'''
add(s)

# ── 8 Side systems ─────────────────────────────────────────────────────────
s = S(8, '', 'g:240,170,420,.24;t:760,370,420,.2;m:420,580,420,.2', 'side')
s.H('A C++ game, a live feed and a crawler, each with one strict rule')
def lane(y, col, name, rule):
    s.R(56, y, 5, 150, '', f'background-color:{HEX[col]};border-radius:2px;', 'data-in')
    s.T(78, y + 2, 290, name, 'm5 ' + CLS[col], 24)
    s.T(78, y + 38, 280, rule, 'ink2', 18)
def box(x, y, ww, hh, a, b, col, mono=False):
    s.R(x, y, ww, hh, 'node', '', 'data-in')
    s.T(x + 14, y + 11, ww - 24, a, 'm5', 18)
    s.T(x + 14, y + 37, ww - 20, b, 'mono ' + CLS[col] if mono else 'ink2', 14.5 if mono else 16)
lane(116, 'GAME', 'STACKBREAKER', 'The proxy target is a constant, so no request can change it.')
box(396, 140, 186, 78, 'Game page', '/play/stackbreaker', 'GAME', True)
box(626, 140, 186, 78, 'Express proxy', '/stackbreaker-api', 'GAME', True)
box(856, 140, 150, 78, 'C++17 engine', '127.0.0.1:8080', 'GAME', True)
s.W('M 582 179 L 624 179', '#b5e04f', 3, 'end', 'data-in="draw" id="w8a"')
s.W('M 812 179 L 854 179', '#b5e04f', 3, 'end', 'data-in="draw" id="w8b"')
s.I(1036, 114, 188, 108, 'stackbreaker.jpg', 'STACKBREAKER running inside Canon', 'border-radius:8px;border:1px solid #3b4351;')
s.T(396, 230, 828, 'One of 10 arcade games. Finishing adds the play time to your log.', 'ink2', 18)
lane(300, 'TV', 'Live activity', 'Public fields only. At most 50 open streams.')
box(396, 326, 186, 78, 'A save', 'log:saved', 'TV', True)
box(626, 326, 186, 78, 'Event bus', 'one Set, in memory', 'TV')
for i in range(3):
    yy = 312 + i * 38
    s.R(900, yy, 150, 30, 'node', '', 'data-in')
    s.T(914, yy + 4, 130, f'open tab {i + 1}', 'tv', 16)
    s.W(f'M 812 365 C 852 365 856 {yy + 15} 898 {yy + 15}', '#4cc8f4', 2, 'end', f'data-in="draw" id="w8t{i}"')
s.W('M 582 365 L 624 365', '#4cc8f4', 3, 'end', 'data-in="draw" id="w8s"')
s.T(1080, 318, 144, '4.8 ms', 'mono m6', 28, 'line-height:1.2;')
s.T(1080, 354, 150, 'median of 20 saves', 'ink2', 16)
lane(484, 'MOVIE', 'Critic crawler', 'If robots.txt cannot be read, the site is skipped.')
for i, (a, b, ww) in enumerate([('robots.txt', 'ask first', 150), ('RSS feed', '2 s between requests', 200), ('Match', 'title in our catalog', 182), ('Excerpt', '300 characters at most', 236)]):
    bx = [396, 578, 810, 1024][i]
    ww = [150, 200, 182, 200][i]
    box(bx, 510, ww, 78, a, b, 'MOVIE')
for i, (x1, x2) in enumerate([(546, 576), (778, 808), (992, 1022)]): s.W(f'M {x1} 549 L {x2} 549', '#ff8a5c', 3, 'end', f'data-in="draw" id="w8c{i}"')
s.T(396, 602, 828, 'IGN’s feed host stopped serving a real robots.txt, so IGN is skipped.', 'ink2', 18)
s.fx('', 'dot8g', 'width:14px;height:14px;border-radius:7px;background:#b5e04f;box-shadow:0 0 14px #b5e04f')
for i in range(3): s.fx('', f'dot8t{i}', 'width:12px;height:12px;border-radius:6px;background:#4cc8f4;box-shadow:0 0 14px #4cc8f4')
s.fx('', 'dot8m', 'width:14px;height:14px;border-radius:7px;background:#ff8a5c;box-shadow:0 0 14px #ff8a5c')
s.notes = '''Three systems sit beside the main app. Each has one rule we did not bend.
STACKBREAKER is our Data Structures project. The browser calls Canon, and Express forwards to the C++ engine on this machine. The address is a constant, so there is no server-side request forgery.
Live activity uses Server-Sent Events. When someone saves a log, every open tab hears about it. Over 20 saves the event arrived in a median of 4.8 milliseconds.
The crawler is a command, never part of a request. It reads robots.txt first. In today's database all 56 critic excerpts are the curated Wikipedia ones that ship with the project for offline use.
Likely question: Why SSE and not WebSockets? Answer: the traffic goes one way, server to browser. EventSource is built in, reconnects by itself and needs no library.
Likely question: What if the C++ engine is down? Answer: the proxy answers 502 in our error shape and the game page shows an offline card.'''
add(s)

# ── 9 AI loop ──────────────────────────────────────────────────────────────
s = S(9, '', 'g:140,560,460,.3;m:640,120,460,.26;t:1140,560,480,.34', 'ai-loop')
s.H('The local model thinks, searches our MongoDB, then picks real titles')
s.R(56, 104, 1168, 48, '', 'background-color:rgba(29,34,43,.9);border:1px solid #3b4351;border-radius:24px;')
s.T(80, 115, 860, 'A mind-bending sci-fi about memory, not too long', 'm5', 19)
s.R(1062, 109, 156, 38, '', 'background-image:linear-gradient(90deg, rgb(181,224,79) 0%, rgb(76,200,244) 100%);border-radius:19px;')
s.T(1062, 116, 156, 'Deep Think', 'c m6', 18, 'color:#0e1014;background-image:linear-gradient(90deg, rgb(181,224,79) 0%, rgb(76,200,244) 100%);clip-path:inset(0 20px);')
cols = [(56, 262, 'Think', '#f2c45a'), (352, 262, 'Search', '#eef0f3'), (648, 262, 'Think again', '#f2c45a'), (944, 280, 'Answer', '#4cc8f4')]
for i, (x, ww, n, c) in enumerate(cols):
    s.R(x, 208, ww, 312, 'glass', f'border-top:1px solid rgba(238,240,243,.13);', f'data-in data-stage="{i}"')
    s.R(x, 208, ww, 4, '', f'background-color:{c};border-radius:2px;')
    s.T(x + 18, 224, ww - 36, n, 'm5', 24, f'color:{c};')
for a, b in ((318, 350), (614, 646), (910, 942)): s.W(f'M {a} 364 L {b} 364', '#eef0f3', 3, 'end')
s.W('M 779 206 C 779 168 483 168 483 204', '#f2c45a', 2, 'end', 'data-in="draw" id="w9loop"', '6 5')
s.R(561, 162, 140, 28, '', 'background-color:#0e1014;border-radius:14px;', 'data-in')
s.T(561, 165, 140, 'may search again', 'c gold', 16)
s.T(74, 264, 230, '“The theme is memory, sci-fi, and the length should be manageable.”', 'ink', 18)
s.T(74, 444, 230, 'Reasoning streams to the page live.', 'ink2', 18)
s.T(370, 264, 236, 'search_catalog(<br>&nbsp;words: "memory",<br>&nbsp;genres: ["Sci-Fi"],<br>&nbsp;max_hours: 10 )', 'mono', 17, 'line-height:1.5;')
s.T(370, 376, 230, '8 titles back', 'm5 ok', 20)
s.T(370, 444, 232, 'Read-only, and we bound every argument.', 'ink2', 18)
s.T(666, 264, 230, '“So ‘Severance’ seems the best fit here.”', 'ink', 18)
s.T(666, 444, 232, 'It weighs real rows from our catalog.', 'ink2', 18)
for i, (k, n) in enumerate([('tv-95396', 'Severance'), ('tv-157239', 'Alien: Earth'), ('tv-79141', 'Scissor Seven')]):
    s.I(962 + i * 84, 266, 76, 114, P(k), n + ' poster', 'border-radius:5px;', f'data-in data-card="{i}"')
s.T(962, 398, 250, 'Its JSON schema only accepts our 10 finalists. Filters then check each reason.', 'ink', 18)
for i, (x, ww, n, c) in enumerate(cols): s.fx('', f'ring9 ring9-{i}', f'left:{x - 1}px;top:207px;width:{ww + 2}px;height:314px;border:3px solid {c};border-radius:15px')
# measured timeline
TX = lambda t: 56 + t / 10.0 * 1168
seg = [(0.16, 2.89, '#f2c45a'), (2.89, 6.94, '#f2c45a'), (6.94, 10.0, '#4cc8f4')]
for a, b, c in seg: s.R(round(TX(a) + 2), 552, round(TX(b) - TX(a) - 4), 14, '', f'background-color:{c};border-radius:3px;', 'data-in="grow"')
s.R(round(TX(2.89)) - 4, 542, 8, 34, '', 'background-color:#eef0f3;border-radius:2px;', 'data-in')
for t in (8.17, 8.89, 9.56): s.R(round(TX(t)) - 2, 546, 4, 26, '', 'background-color:#eef0f3;', 'data-in')
for t, l, c in ((0, '0 s', ''), (2.89, '2.9 s tool call', 'c'), (6.94, '6.9 s answer', 'c'), (8.6, '8.2 s 1st card', ''), (10, '10.0 s', 'r')):
    xx = TX(t) - (80 if c == 'c' else 90 if c == 'r' else 45 if t == 8.6 else 0)
    s.T(round(xx), 580, 160 if c == 'c' else 90 if c == 'r' else 150, l, f'mono {c}', 15)
s.fx('', 'head9', 'left:56px;top:536px;width:3px;height:46px;background:#fff;box-shadow:0 0 14px #fff')
s.T(56, 616, 1168, 'One real run, 26 Dec 2026: qwen3:1.7b on this laptop’s RTX 4070.', 'mut', 16)
s.notes = '''This is the technical high point. The model runs on this laptop through Ollama. No question leaves the machine.
In Fast mode it answers directly. In Deep Think it first reasons, and we stream that reasoning to the page.
Then it calls a tool. It asked our catalog for memory, sci-fi, up to ten hours, and got eight real titles back. It reads those rows and thinks again.
The answer is a separate call with thinking off and a JSON schema. The slug field is an enum of the finalists, so the model cannot return a title we do not have.
The bar at the bottom is one real run: tool call at 2.9 seconds, first card at 8.2, done at 10.
Likely question: How does the stream reach the browser? Answer: the POST answers with text/event-stream. We read it with fetch, because EventSource can only send GET.
Likely question: What if the model writes nonsense as the reason? Answer: a filter replaces a reason that names another title, rejects its own title, or claims something only another candidate has.'''
add(s)

# ── 10 AI power + duel ─────────────────────────────────────────────────────
s = S(10, '', 'g:180,520,420,.26;m:900,520,420,.28;t:1100,140,420,.28', 'ai-power')
s.H('The laptop decides: 8B on a free GPU, 1.7B when something else has it')
qs = [('On battery?', 'no', 0), ('Under 9 tokens/s lately?', 'no', 0), ('Under 5,400 MiB of GPU free?', 'yes, 2,304', 1)]
for i, (q, a, hot) in enumerate(qs):
    y = 118 + i * 96
    s.R(56, y, 330, 54, 'node', 'border-color:#f2c45a;' if hot else '', f'data-in data-q="{i}"')
    s.T(72, y + 15, 306, q, 'm5', 18)
    if i < 2: s.W(f'M 221 {y + 54} L 221 {y + 94}', '#8d94a0', 2, 'end')
    s.W(f'M 386 {y + 27} L 424 {y + 27}' if i == 0 else f'M 386 {y + 27} L 424 {y + 27}', '#f2c45a' if hot else '#3b4351', 3 if hot else 2, '')
    if i < 2: s.T(238, y + 62, 60, 'no', 'mut', 15)
    else: s.T(438, y + 28, 126, a.split(', ')[1] + ' today', 'gold', 16)
s.W('M 424 145 L 424 384', '#3b4351', 2, '')
s.W('M 424 337 L 424 384', '#f2c45a', 3, 'end', 'data-in="draw" id="w10eco"')
s.W('M 150 364 L 150 384', '#8d94a0', 2, 'end')
s.R(56, 388, 246, 132, 'glass')
s.T(72, 398, 220, 'Full', 'm5', 22)
s.T(72, 428, 220, 'canon-qwen3:8b', 'mono', 16)
s.T(72, 454, 220, '18 candidates,<br>2 rounds of tools', 'ink2', 16)
s.R(318, 388, 246, 132, 'glass', 'border-color:#f2c45a;')
s.T(334, 398, 220, 'Saver', 'm5 gold', 22)
s.T(334, 428, 220, 'qwen3:1.7b', 'mono', 16)
s.T(334, 454, 220, '10 candidates,<br>1 round of tools', 'ink2', 16)
s.T(56, 552, 510, 'Ollama off? Smart Match ranks the same catalog without a model, so the page still works.', 'ink2', 18)
s.T(640, 112, 584, 'Seconds to the full answer, qwen3:1.7b', 'ink2', 18)
for i, (n, v, c, lab) in enumerate([('Fast, GPU', 4.1, '#4cc8f4', '4.1'), ('Fast, CPU only', 8.9, '#5f6a7a', '8.9'), ('Deep Think, GPU', 10.0, '#4cc8f4', '10.0'), ('Deep Think, CPU only', 26, '#5f6a7a', '26'), ('Head-to-Head, GPU', 6.1, '#4cc8f4', '6.1')]):
    y = 146 + i * 34
    s.T(640, y, 190, n, '', 17)
    s.R(836, y + 4, round(v * 12.6), 18, '', f'background-color:{c};border-radius:3px;', 'data-in="grow"')
    s.T(844 + round(v * 12.6), y, 50, lab, 'mono m6', 17)
s.R(640, 330, 584, 318, 'glass')
s.T(660, 344, 540, 'Head-to-Head: “a quiet Sunday evening”', 'm5', 20)
for i, (k, n, l1, l2, wl, t) in enumerate([('movie-329865', 'Arrival', '1.9 h', '4.3★ from 2', 'Watch out: cerebral', 'MOVIE'), ('tv-95396', 'Severance', '19 episodes', '2.9★ from 4', 'Watch out: requires patience', 'TV')]):
    x = 660 + i * 280
    win = i == 0
    s.R(x, 382, 264, 178, '', f'background-color:#161a21;border-radius:10px;border:{"2px solid #ff8a5c" if win else "1px solid #2a303b"};', f'data-in data-duel="{i}"')
    s.I(x + 12, 396, 100, 150, P(k), n + ' poster', 'border-radius:5px;')
    s.T(x + 124, 394, 134, n, 'm5', 20)
    s.T(x + 124, 424, 134, f'{l1}<br>{l2}', 'ink2', 16, 'line-height:1.45;')
    s.T(x + 124, 480, 134, wl, 'mut', 16, 'line-height:1.35;')
s.T(660, 572, 548, '<span class="movie m5">Canon’s pick: Arrival.</span> The numbers come from MongoDB. The model writes the judgement.', 'ink2', 18)
s.notes = '''The same laptop has to run a game and the AI, so Canon asks three questions before every answer: am I on battery, was the big model slow in the last five minutes, and is there room on the GPU.
Right now another program holds the GPU memory, so Canon uses the 1.7B model, and the page says Saver mode.
On the right, the cost: Deep Think takes about 10 seconds on the GPU and 26 on the CPU alone. All five bars are the small model.
Head-to-Head takes two or three titles and must name one winner. Every number on the card is from our database.
How it was timed: the GPU bars are our own runs today, from request to final event. The CPU bars are from an earlier run the same day with the GPU switched off for Ollama.
Likely question: Why 5,400 MiB? Answer: that is what the 8B weights and a 4k context needed when we measured them on this laptop.
Likely question: What is the weakest part? Answer: the small model's writing. That is why its reasons are filtered and the ranking has a local fallback.'''
add(s)

# ── 11 Bug story ───────────────────────────────────────────────────────────
s = S(11, '', 'g:1100,240,400,.2;m:200,240,400,.24;t:640,640,360,.14', 'challenge')
s.H('Same weights, one missing template: the fix turned on thinking')
s.R(56, 108, 544, 240, 'glass')
s.T(78, 122, 500, 'qwen3-abliterated:8b, as downloaded', 'mono m6', 17)
s.T(78, 158, 500, 'capabilities: <span class="danger">completion</span>', 'mono', 18)
s.T(78, 200, 500, 'think: true<br>400 “does not support thinking”', 'mono ink2', 16, 'line-height:1.5;')
s.T(78, 260, 500, 'tools: […]<br>400 “does not support tools”', 'mono ink2', 16, 'line-height:1.5;')
s.R(680, 108, 544, 240, 'glass', 'border-color:#7fc37a;')
s.T(702, 122, 500, 'canon-qwen3:8b, our build', 'mono m6', 17)
s.T(702, 158, 510, 'capabilities: <span class="ok">completion, tools, thinking</span>', 'mono', 18)
s.R(702, 202, 500, 74, '', 'background-color:rgba(127,195,122,.14);border-radius:8px;', 'data-in id="fix"')
s.T(718, 212, 480, 'renderer: qwen3-vl-thinking<br>parser: &nbsp; qwen3-thinking', 'mono ok', 17, 'line-height:1.6;')
s.T(702, 292, 500, 'Two declared lines. No new download.', 'ink2', 18)
s.W('M 602 228 L 678 228', '#7fc37a', 3, 'end')
s.R(56, 356, 1168, 52, '', 'background-color:#1d222b;border:1px solid #f2c45a;border-radius:6px;', 'data-in id="blob"')
s.T(78, 369, 1120, '<span class="gold">sha256:0bdba3b32d45…</span> &nbsp; one 5.03 GB file, shared by both', 'mono', 18)
s.T(56, 432, 1168, 'One call to <span class="mono" style="font-size:17px">/api/show</span> gave the answer: with no chat template, Ollama assumed plain completion.', 'ink2', 18)
s.R(56, 492, 1168, 1, '', 'background-color:#3b4351;')
for i, (a, b) in enumerate([('“Like Arrival” returned Arrival', 'The model chose the film the user had named. Our code now drops it.'), ('PSP games need an isolated page', 'Isolation blocks TMDB posters. COEP credentialless allows both.'), ('Two saves at the same moment', 'The unique index rejects one. Our route retries it as an update.')]):
    s.T(56 + i * 400, 514, 368, a, 'm5', 20)
    s.T(56 + i * 400, 548, 368, b, 'ink2', 18)
s.notes = '''This is the bug worth telling. We had an 8B Qwen3 model that is meant to think and call tools. Ollama refused both with a 400.
The model card said it could. So we asked Ollama what it believed: api/show listed one capability, completion. The community build shipped without a chat template, so Ollama did not know how to talk to it.
We built a second model from the same file and declared Qwen3's renderer and parser. Both entries point to the same sha256. I re-ran both calls today: the old name still fails, ours lists tools and thinking.
npm run ai:setup does this on any machine.
Likely question: What does a renderer do? Answer: it turns our list of messages into the exact text format the model was trained on. The parser does the reverse, and splits thinking and tool calls from the answer.
Likely question: What is COEP credentialless? Answer: other sites' images load without cookies, so they need no special header. The stricter require-corp would have blocked the posters.'''
add(s)

# ── 12 Tests ───────────────────────────────────────────────────────────────
s = S(12, '', 'g:200,460,420,.16;m:720,140,320,.1;t:1160,300,420,.18', 'tests')
s.H('313 tests pass in 40 seconds, and none needs the internet')
T = [('api.ai', 21), ('api.aiStream', 18), ('api.stackbreaker', 16), ('api.media', 13), ('api.arcade', 10), ('api.logs', 10), ('api.arcadeRoms', 9), ('api.core', 9), ('api.social', 9), ('api.auth', 7), ('api.events', 7), ('api.system', 4), ('api.hubs', 3), ('scraper.pure', 33), ('validation', 29), ('models', 11), ('rankingEngine', 11), ('stackbreakerProcess', 11), ('seed', 10), ('compatibility', 9), ('crawler', 9), ('upstream', 7), ('eventBus', 5), ('floorGuard', 5), ('catalogHydrate', 4), ('errorHandler', 3), ('scrape', 2)]
assert len(T) == 27 and sum(n for _, n in T) == 285
for i, (n, v) in enumerate(T):
    x = 56 + i * 26 + (14 if i > 12 else 0)
    h = v * 8
    col = '#4cc8f4' if i < 2 else '#8d94a0' if i < 13 else '#f2c45a' if n in ('validation', 'rankingEngine', 'compatibility', 'scraper.pure') else '#5f6a7a'
    s.R(x, 412 - h, 21, h, '', f'background-color:{col};border-radius:2px 2px 0 0;', 'data-in="up"')
s.R(56, 412, 716, 4, '', 'background-color:#eef0f3;', 'data-in="wipe"')
s.T(56, 210, 60, '21', 'mono tv', 16, '', 'data-in')
s.T(406, 118, 40, '33', 'mono gold', 16, '', 'data-in')
s.T(56, 426, 340, '13 API suites. <span class="tv">Cyan: the AI routes</span>', 'ink2', 17)
s.T(410, 426, 366, '14 unit suites. <span class="gold">Gold: pure rules</span>', 'ink2', 17)
s.T(56, 456, 716, 'One spine per test file, as tall as its test blocks.', 'mut', 16)
s.T(836, 112, 388, 'Server code run by the tests', 'ink2', 18)
for i, (n, v) in enumerate([('Lines', 97.6), ('Functions', 96.2), ('Statements', 95.6), ('Branches', 85.8)]):
    y = 148 + i * 44
    s.T(836, y, 110, n, '', 18)
    s.R(948, y + 4, 200, 18, '', 'background-color:#2a303b;border-radius:3px;', '')
    s.R(948, y + 4, round(v * 2), 18, '', f'background-color:{"#eef0f3" if i < 3 else "#8d94a0"};border-radius:3px;', 'data-in="grow"')
    s.T(1152, y, 72, f'{v}%', 'mono r', 17)
s.T(836, 334, 388, 'Six pure modules must stay above 90% or the run fails.', 'ink2', 18)
s.R(56, 506, 1168, 1, '', 'background-color:#3b4351;')
for i, (a, b) in enumerate([('A stub, not a model', 'A small server plays Ollama: slow, broken, or inventing titles.'), ('Every route, twice', 'One success and one failure test, on a separate database.'), ('12 pages at 375 px', 'Measured in Chrome. None scrolls sideways.')]):
    s.T(56 + i * 400, 520, 368, a, 'm5', 20)
    s.T(56 + i * 400, 552, 368, b, 'ink2', 18)
s.notes = '''npm run check runs lint, a guard script against skipped tests and leaked keys, and then the suite with coverage. On 26 December it passed 313 tests in 27 files in 40 seconds.
Each spine on the shelf is a test file. The tall gold ones are the crawler parsers and the validation rules, because those take the strangest input.
No test touches the internet. TMDB and RSS answers are saved fixtures, and Ollama is replaced by a stub we can make slow, broken or dishonest.
Likely question: Why is branch coverage lower? Answer: error paths. The weakest file is aiProfile.js at 76 percent of lines, because it asks Windows and nvidia-smi about real hardware. The decision itself is a pure function with its own tests.
Likely question: Do you test the front end? Answer: not with automated tests. We lint it and check it in the browser. That is the next thing I would add.'''
add(s)

# ── 13 Demo ────────────────────────────────────────────────────────────────
s = S(13, '', 'g:200,160,420,.26;m:1100,420,460,.3;t:640,680,420,.24', 'demo')
s.H('Live demo: six stops in about four minutes')
s.R(56, 104, 1168, 50, '', 'background-color:#161a21;border:1px solid #3b4351;border-radius:8px;')
s.T(76, 116, 700, '<span class="game">$</span> npm run demo', 'mono', 19)
s.T(700, 117, 504, 'then open localhost:5173', 'mono r ink2', 18)
steps = [('0:00', 'Log in as <span class="mono">demo</span>', 'The password is in README.md.', '#eef0f3'),
         ('0:30', 'Search <span class="mono">Ctrl K</span>, open Nightmare of the Wolf', 'Add to your movie shelf, Watched, Add to shelf.', '#ff8a5c'),
         ('1:10', 'Franchises, The Witcher', 'The bar goes from 20% to 27%.', '#b5e04f'),
         ('1:40', 'Ask Canon, choose Deep Think, type:', '“A mind-bending sci-fi about memory, not too long”. About 10 s.', '#4cc8f4'),
         ('2:30', 'Compare on two picks, then Decide for me', 'One winner, with reasons. About 6 s.', '#4cc8f4'),
         ('3:10', 'Profile of <span class="mono">mira</span>, then Arcade, STACKBREAKER', '89% match. Play a hand, then Finish & log session.', '#b5e04f')]
s.R(133, 178, 3, 420, '', 'background-color:#3b4351;', 'data-in="up"')
for i, (t, a, b, c) in enumerate(steps):
    y = 170 + i * 74
    s.T(56, y + 2, 64, t, 'mono ink2', 18)
    s.R(126, y + 6, 17, 17, '', f'border-radius:50%;background-color:{c};', f'data-in="pop" data-stop="{i}"')
    s.T(166, y - 1, 660, a, 'm5', 21)
    s.T(166, y + 28, 700, b, 'ink2', 18)
s.I(908, 178, 316, 218, 'ask.jpg', 'Ask Canon showing the live reasoning trace', 'border-radius:10px;border:1px solid #3b4351;')
s.T(908, 406, 316, 'Ask Canon mid-thought', 'mut', 16)
s.T(908, 446, 316, 'If something is slow', 'm5 gold', 20)
s.T(908, 476, 316, 'Use Fast: about 4 s. If Ollama stops, Smart Match still answers.', 'ink2', 18)
s.T(908, 556, 316, 'After: Edit your log, then Remove from shelf.', 'ink2', 18)
s.notes = '''Before we start: npm run demo is already running, and I have a second tab on the home page so you can watch the live strip.
Stop 1, log in as demo. Stop 2, Control K, type nightmare, open the film, Add to your movie shelf, choose Watched, Add to shelf. Look at the second tab: the save appears there by itself.
Stop 3, the Witcher hub now says 27 percent. Stop 4, Ask Canon with Deep Think. Read one line of the reasoning aloud and point at the line that says the model searched. Stop 5, press Compare on two picks and Decide for me.
Stop 6, mira's profile for the 89 percent, then STACKBREAKER. Close with Finish and log session.
If the first answer is instant, it came from the 15 minute cache: change one word.
Likely question: Can you run it with no internet? Answer: yes. Set OFFLINE_MODE to true. The catalog, the AI and the games are all local. Only posters and new search results need the network.'''
add(s)

# ── 14 Close ───────────────────────────────────────────────────────────────
s = S(14, '', 'g:420,300,460,.34;m:640,260,460,.32;t:860,300,460,.34', 'close')
s.T(56, 62, 1168, 'One shelf. Three media. One laptop.', 'm5', 64, 'line-height:1.1;letter-spacing:-2.4px;', 'data-in="title"')
for i, (a, b) in enumerate([('One log model', 'Three media share one collection and one completion bar.'), ('Rules in the database', 'Unique, text and TTL indexes hold even when our own code is wrong.'), ('AI we can check', 'It shows its reasoning and can only answer from our catalog.')]):
    s.T(56 + i * 400, 168, 360, a, 'm5', 24)
    s.T(56 + i * 400, 204, 352, b, 'ink2', 19)
fin = ['game-3328', 'movie-335984', 'tv-94605', 'game-274755', 'movie-693134', 'tv-126308', 'game-9767', 'movie-129', 'tv-95396', 'game-3990', 'movie-329865', 'tv-83867']
for i, k in enumerate(fin):
    t = {'g': 'GAME', 'm': 'MOVIE', 't': 'TV'}[k[0]]
    x = 56 + i * 98
    s.I(x, 330, 90, 135, P(k), f'{k} poster', 'border-radius:6px;', f'data-in="{["left", "up", "right"][i % 3]}"')
    s.R(x, 465, 90, 5, '', f'background-color:{HEX[t]};', '')
s.R(56, 470, 1168, 4, '', 'background-color:#eef0f3;border-radius:2px;', 'data-in="wipe"')
s.T(56, 494, 780, 'Next: front-end tests, imports from other trackers, a real deployment.', 'ink2', 19)
s.T(900, 486, 324, 'Questions?', 'm5 r', 40, 'line-height:1.2;letter-spacing:-1.2px;')
s.T(56, 612, 1168, 'This product uses the TMDB API but is not endorsed or certified by TMDB. Game data from RAWG (rawg.io). Posters belong to their owners.', 'mut', 14)
s.notes = '''To close: Canon keeps games, films and series on one shelf. The rules live in the database, not only in our code. And the AI is local, it shows its reasoning, and it can only answer from titles we really have.
If we continued, I would add front-end tests first, then imports from other trackers, then a real deployment.
Thank you. We are happy to take questions.
Likely question: What would break first with many users? Answer: the leaderboard is computed on every request. That is right for a few thousand logs. Later we would cache it. The live event bus is in one process, so two servers would need something shared, such as Redis.
Likely question: Is the AI safe to expose? Answer: its tools only read, its arguments are bounded, its text is shown as plain text, and the route allows 20 requests a minute.'''
add(s)

heads = ''.join(f'<marker id="h{c}" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="{m}" markerHeight="{m}" orient="auto"><path d="M0 0L10 5L0 10z" style="fill:#{c}"/></marker>' for c, m in [('f2c45a', 4), ('7fc37a', 4), ('ff8a5c', 4.5), ('4cc8f4', 4.5), ('b5e04f', 4.5), ('eef0f3', 4), ('8d94a0', 5), ('5a6474', 5), ('3b4351', 5)])
doc = f'<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Canon slides (source)</title><link rel="stylesheet" href="slides.css"></head><body style="margin:0;background:#333"><svg id="defs" width="0" height="0" style="position:absolute"><defs>{heads}</defs></svg>\n' + '\n'.join(out) + '\n</body></html>'
open('slides.html', 'w', encoding='utf8').write(doc)
print(len(out), 'slides')
