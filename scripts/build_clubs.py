import csv
import json
import collections
from pathlib import Path

CSV_PATH = Path(r'C:\Users\PC\.gemini\antigravity\brain\fbd4ffe9-52a7-42db-88b3-d4bd40b986b8\scratch\players.csv')
OUT_PATH = Path(r'C:\Users\PC\vsc\become a legend\bcalegend\src\data\clubs.json')

INCLUDED_LEAGUES = [
    'K League 1',
    'Premier League',
    'EFL Championship',
    'EFL League One',
    'EFL League Two',
    'LALIGA EA SPORTS',
    'LALIGA HYPERMOTION',
    'Bundesliga',
    'Bundesliga 2',
    '3. Liga',
    'Serie A Enilive',
    'Serie BKT',
    "Ligue 1 McDonald's",
    'Ligue 2 BKT',
    'Eredivisie',
    'Liga Portugal',
    'MLS',
    'ROSHN Saudi League',
    'Trendyol Süper Lig',
    'Scottish Premiership',
    'CSL',
]

# Authentic Korean display names, short scoreboard codes, and kit colors for all 12 K League 1 clubs
KLEAGUE_META = {
    'Ulsan HD FC': {
        'ko': '울산 HD',
        'short': 'ULS',
        'jersey': '#0b53c1',
        'shorts': '#0b53c1',
        'sock': '#083a8a',
        'accent': '#ffd147',
    },
    'Jeonbuk Hyundai': {
        'ko': '전북 현대',
        'short': 'JBH',
        'jersey': '#007a3d',
        'shorts': '#005b2d',
        'sock': '#007a3d',
        'accent': '#d9ff43',
    },
    'FC Seoul': {
        'ko': 'FC 서울',
        'short': 'SEL',
        'jersey': '#c81d25',
        'shorts': '#191b1f',
        'sock': '#c81d25',
        'accent': '#191b1f',
    },
    'Pohang Steelers': {
        'ko': '포항 스틸러스',
        'short': 'POH',
        'jersey': '#b51923',
        'shorts': '#17191d',
        'sock': '#17191d',
        'accent': '#17191d',
    },
    'Daejeon Hana': {
        'ko': '대전 하나',
        'short': 'DJN',
        'jersey': '#6e1d36',
        'shorts': '#173e35',
        'sock': '#6e1d36',
        'accent': '#26a68c',
    },
    'Gangwon FC': {
        'ko': '강원 FC',
        'short': 'GWN',
        'jersey': '#f15a24',
        'shorts': '#1b2838',
        'sock': '#f15a24',
        'accent': '#127a57',
    },
    'Gimcheon Sangmu': {
        'ko': '김천 상무',
        'short': 'GIM',
        'jersey': '#d62828',
        'shorts': '#1d3557',
        'sock': '#d62828',
        'accent': '#f4f7f2',
    },
    'Gwangju FC': {
        'ko': '광주 FC',
        'short': 'GWJ',
        'jersey': '#e9b526',
        'shorts': '#1e2024',
        'sock': '#e9b526',
        'accent': '#9e1b32',
    },
    'Incheon United': {
        'ko': '인천 유나이티드',
        'short': 'INC',
        'jersey': '#134074',
        'shorts': '#161a1e',
        'sock': '#134074',
        'accent': '#1e272e',
    },
    'Jeju United': {
        'ko': '제주 유나이티드',
        'short': 'JEJ',
        'jersey': '#f26522',
        'shorts': '#1f2328',
        'sock': '#f26522',
        'accent': '#f4f7f2',
    },
    'FC Anyang': {
        'ko': 'FC 안양',
        'short': 'ANY',
        'jersey': '#5a2a82',
        'shorts': '#231533',
        'sock': '#5a2a82',
        'accent': '#e4b34d',
    },
    'Bucheon FC 1995': {
        'ko': '부천 FC',
        'short': 'BCN',
        'jersey': '#d41f2a',
        'shorts': '#17191d',
        'sock': '#d41f2a',
        'accent': '#17191d',
    },
}

# Authentic colors for famous international clubs
GLOBAL_KITS = {
    'Arsenal': ('#e01926', '#f4f7f2', '#e01926', 'ARS'),
    'Chelsea': ('#034694', '#034694', '#f4f7f2', 'CHE'),
    'Liverpool': ('#c8102e', '#c8102e', '#c8102e', 'LIV'),
    'Manchester City': ('#6cabdd', '#f4f7f2', '#6cabdd', 'MCI'),
    'Manchester Utd': ('#da291c', '#f4f7f2', '#17191d', 'MUN'),
    'Spurs': ('#f0f2f5', '#132257', '#f0f2f5', 'TOT'),
    'Newcastle Utd': ('#1b1e23', '#1b1e23', '#1b1e23', 'NEW'),
    'Aston Villa': ('#670e36', '#f4f7f2', '#95bfe5', 'AVL'),
    'Real Madrid': ('#f4f5f7', '#f4f5f7', '#f4f5f7', 'RMA'),
    'FC Barcelona': ('#004d98', '#004d98', '#a50044', 'BAR'),
    'Atlético de Madrid': ('#cb3524', '#1d3557', '#cb3524', 'ATM'),
    'FC Bayern München': ('#dc052d', '#dc052d', '#dc052d', 'FCB'),
    'Borussia Dortmund': ('#fde100', '#191b1f', '#fde100', 'BVB'),
    'Bayer 04 Leverkusen': ('#e32221', '#17191d', '#17191d', 'B04'),
    'Paris SG': ('#004170', '#004170', '#004170', 'PSG'),
    'Inter': ('#010e80', '#111418', '#010e80', 'INT'),
    'AC Milan': ('#fb090b', '#17191d', '#17191d', 'MIL'),
    'Juventus': ('#f2f2f2', '#1a1a1a', '#f2f2f2', 'JUV'),
    'SSC Napoli': ('#12a0d7', '#f4f7f2', '#12a0d7', 'NAP'),
    'AS Roma': ('#8e1f2f', '#8e1f2f', '#8e1f2f', 'ROM'),
    'LAFC': ('#1d1f22', '#1d1f22', '#c39e6d', 'LAF'),
    'Inter Miami CF': ('#f5b6cd', '#f5b6cd', '#191b1f', 'MIA'),
    'FC Porto': ('#005ca9', '#005ca9', '#f4f7f2', 'POR'),
    'SL Benfica': ('#e81b23', '#f4f7f2', '#e81b23', 'BEN'),
    'Sporting CP': ('#008057', '#191b1f', '#008057', 'SCP'),
    'Al Hilal': ('#004b93', '#004b93', '#f4f7f2', 'HIL'),
    'Al Nassr': ('#f9d616', '#003a96', '#f9d616', 'NSR'),
    'Al Ittihad': ('#f5d000', '#1a1c20', '#1a1c20', 'ITT'),
    'Ajax': ('#f2f2f2', '#f2f2f2', '#d2122e', 'AJX'),
    'PSV': ('#d52b1e', '#1a1c20', '#f4f7f2', 'PSV'),
    'Feyenoord': ('#d91e2b', '#1a1c20', '#1a1c20', 'FEY'),
    'Celtic': ('#018749', '#f4f7f2', '#f4f7f2', 'CEL'),
    'Galatasaray': ('#a90432', '#f4f7f2', '#fdb912', 'GAL'),
    'Fenerbahçe': ('#002d72', '#002d72', '#ffed00', 'FNB'),
    'Beşiktaş': ('#1a1c20', '#f4f7f2', '#1a1c20', 'BJK'),
    'Wolves': ('#fdb913', '#1a1c20', '#fdb913', 'WOL'),
    'Birmingham City': ('#0033a0', '#f4f7f2', '#0033a0', 'BIR'),
}

FALLBACK_PALETTE = [
    ('#1e5cb3', '#f4f7f2', '#1e5cb3'),
    ('#c0392b', '#1e272e', '#c0392b'),
    ('#16a085', '#f4f7f2', '#16a085'),
    ('#2c3e50', '#f4f7f2', '#2c3e50'),
    ('#d35400', '#1e272e', '#d35400'),
    ('#8e44ad', '#f4f7f2', '#8e44ad'),
    ('#e67e22', '#1e272e', '#e67e22'),
    ('#27ae60', '#f4f7f2', '#27ae60'),
]


def safe_int(val, fallback):
    try:
        return int(float(val))
    except (ValueError, TypeError):
        return fallback


def make_short_code(name: str) -> str:
    clean = ''.join(ch for ch in name.upper() if ch.isalpha())
    return (clean[:3] or 'CLB')


def main():
    with CSV_PATH.open('r', encoding='utf-8-sig', errors='replace') as f:
        reader = csv.reader(f)
        first = next(reader, None)
        # Support both headered CSV and headerless Google Sheet export
        has_header = bool(first and first[0].strip().lower() in ('player_id', 'id', 'sofifa_id'))
        all_rows = list(reader) if has_header else ([first] + list(reader) if first else [])

    grouped = collections.defaultdict(list)
    for r in all_rows:
        if len(r) < 24:
            continue
        lg = r[8].strip()
        if lg not in INCLUDED_LEAGUES:
            continue
        if r[10].strip() != "Men's Football":
            continue
        club = r[7].strip()
        if not club:
            continue
        grouped[(lg, club)].append(r)

    league_order = {lg: i for i, lg in enumerate(INCLUDED_LEAGUES)}
    clubs_out = []

    for (lg, club), players in sorted(grouped.items(), key=lambda kv: (league_order[kv[0][0]], kv[0][1])):
        players.sort(key=lambda x: -safe_int(x[4], 60))
        is_kl = lg == 'K League 1'
        chosen = players if is_kl else players[:18]
        # Guarantee at least 1 GK in every squad
        if not any(p[5].strip() == 'GK' for p in chosen):
            gk = next((p for p in players if p[5].strip() == 'GK'), None)
            if gk:
                chosen.append(gk)

        compact_players = []
        for p in chosen:
            cname = p[1].strip()
            fname = p[2].strip()
            lname = p[3].strip()
            name = cname or f'{fname} {lname}'.strip() or lname or 'Player'
            ovr = safe_int(p[4], 62)
            pos = p[5].strip() or 'CM'
            pace = safe_int(p[18], ovr)
            sho = safe_int(p[19], ovr - 5)
            pas = safe_int(p[20], ovr - 3)
            dri = safe_int(p[21], ovr - 2)
            defn = safe_int(p[22], max(25, ovr - 12))
            phy = safe_int(p[23], ovr - 2)
            left_foot = 1 if p[11].strip() == 'Left' else 0
            alt = p[6].strip()
            compact_players.append([name, pos, ovr, pace, sho, pas, dri, defn, phy, left_foot, alt])

        top11 = sorted(compact_players, key=lambda x: -x[2])[:11]
        avg_ovr = round(sum(x[2] for x in top11) / max(1, len(top11)))

        if club in KLEAGUE_META:
            m = KLEAGUE_META[club]
            ko = m['ko']
            short = m['short']
            jersey, shorts, sock, accent = m['jersey'], m['shorts'], m['sock'], m['accent']
        elif club in GLOBAL_KITS:
            jersey, shorts, sock, short = GLOBAL_KITS[club]
            ko = club
            accent = shorts
        else:
            pal = FALLBACK_PALETTE[sum(ord(c) for c in club) % len(FALLBACK_PALETTE)]
            jersey, shorts, sock = pal
            short = make_short_code(club)
            ko = club
            accent = shorts

        clubs_out.append({
            'id': f"{lg}::{club}",
            'league': lg,
            'name': club,
            'ko': ko,
            'short': short,
            'ovr': avg_ovr,
            'kit': [jersey, shorts, sock, accent],
            'players': compact_players,
        })

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    data = {
        'leagues': INCLUDED_LEAGUES,
        'clubs': clubs_out,
    }
    OUT_PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    total_players = sum(len(c['players']) for c in clubs_out)
    print(f'Wrote {len(clubs_out)} clubs and {total_players} players to {OUT_PATH} ({OUT_PATH.stat().st_size} bytes)')


if __name__ == '__main__':
    main()
