import csv
import json
import re
import unicodedata
from pathlib import Path

from hangulize import hangulize

ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / "scripts" / "players.csv"
CLUBS_PATH = ROOT / "src" / "data" / "clubs.json"
FULL_INDEX_PATH = ROOT / "scripts" / "players_full_index.json"

# Direct hangulize language mapping by player nationality (from players.csv col 9)
NAT_TO_HANGULIZE = {
    "Spain": "spa",
    "Argentina": "spa",
    "Uruguay": "spa",
    "Colombia": "spa",
    "Mexico": "spa",
    "Chile": "spa",
    "Paraguay": "spa",
    "Ecuador": "spa",
    "Peru": "spa",
    "Venezuela": "spa",
    "Bolivia": "spa",
    "Costa Rica": "spa",
    "Panama": "spa",
    "Honduras": "spa",
    "Guatemala": "spa",
    "El Salvador": "spa",
    "Cuba": "spa",
    "Dominican Republic": "spa",
    "Italy": "ita",
    "San Marino": "ita",
    "Germany": "deu",
    "Austria": "deu",
    "Switzerland": "deu",
    "Liechtenstein": "deu",
    "Portugal": "por",
    "Brazil": "por",
    "Angola": "por",
    "Mozambique": "por",
    "Cape Verde Islands": "por",
    "Guinea-Bissau": "por",
    "Holland": "nld",
    "Netherlands": "nld",
    "Belgium": "nld",
    "Suriname": "nld",
    "Turkey": "tur",
    "Türkiye": "tur",
    "Poland": "pol",
    "Sweden": "swe",
    "Norway": "swe",
    "Denmark": "swe",
    "Faroe Islands": "swe",
    "Finland": "fin",
    "Iceland": "isl",
    "Romania": "ron",
    "Moldova": "ron",
    "Hungary": "hun",
    "Czech Republic": "ces",
    "Czechia": "ces",
    "Slovakia": "slk",
    "Slovenia": "slv",
    "Croatia": "hbs",
    "Serbia": "hbs",
    "Bosnia & Herzegovina": "hbs",
    "Bosnia and Herzegovina": "hbs",
    "Montenegro": "hbs",
    "North Macedonia": "mkd",
    "Greece": "ell",
    "Cyprus": "ell",
    "Russia": "rus",
    "Belarus": "bel",
    "Ukraine": "ukr",
    "Bulgaria": "bul",
    "Albania": "sqi",
    "Kosovo": "sqi",
    "Georgia": "kat",
    "Azerbaijan": "aze",
    "Estonia": "est",
    "Latvia": "lav",
    "Lithuania": "lit",
    "Japan": "jpn",
    "Vietnam": "vie",
    "Wales": "cym",
}

LEAGUE_TO_LANG = {
    "K League 1": "kor",
    "Premier League": "eng",
    "EFL Championship": "eng",
    "EFL League One": "eng",
    "EFL League Two": "eng",
    "Scottish Premiership": "eng",
    "MLS": "eng",
    "LALIGA EA SPORTS": "spa",
    "LALIGA HYPERMOTION": "spa",
    "Serie A Enilive": "ita",
    "Serie BKT": "ita",
    "Bundesliga": "deu",
    "Bundesliga 2": "deu",
    "3. Liga": "deu",
    "Ligue 1 McDonald's": "fra",
    "Ligue 2 BKT": "fra",
    "Eredivisie": "nld",
    "Liga Portugal": "por",
    "Trendyol Süper Lig": "tur",
    "ROSHN Saudi League": "eng",
    "CSL": "eng",
}

# Exact Korean names for famous clubs (preserves authentic Korean broadcast naming)
CLUB_KO_OVERRIDES = {
    # Premier League
    "Arsenal": "아스널",
    "Aston Villa": "아스톤 빌라",
    "AFC Bournemouth": "본머스",
    "Bournemouth": "본머스",
    "Brentford": "브렌트퍼드",
    "Brighton": "브라이튼",
    "Brighton & Hove Albion": "브라이튼",
    "Burnley": "번리",
    "Chelsea": "첼시",
    "Crystal Palace": "크리스탈 팰리스",
    "Everton": "에버튼",
    "Fulham": "풀럼",
    "Ipswich Town": "입스위치 타운",
    "Leeds United": "리즈 유나이티드",
    "Leicester City": "레스터 시티",
    "Liverpool": "리버풀",
    "Manchester City": "맨체스터 시티",
    "Man City": "맨체스터 시티",
    "Manchester Utd": "맨체스터 유나이티드",
    "Manchester United": "맨체스터 유나이티드",
    "Newcastle Utd": "뉴캐슬 유나이티드",
    "Newcastle United": "뉴캐슬 유나이티드",
    "Nottingham Forest": "노팅엄 포레스트",
    "Nott'm Forest": "노팅엄 포레스트",
    "Southampton": "사우샘프턴",
    "Sunderland": "선덜랜드",
    "Spurs": "토트넘 홋스퍼",
    "Tottenham Hotspur": "토트넘 홋스퍼",
    "West Ham": "웨스트햄 유나이티드",
    "West Ham United": "웨스트햄 유나이티드",
    "Wolves": "울버햄튼",
    "Wolverhampton Wanderers": "울버햄튼",
    # LALIGA
    "Real Madrid": "레알 마드리드",
    "FC Barcelona": "FC 바르셀로나",
    "Barcelona": "FC 바르셀로나",
    "Atlético Madrid": "아틀레티코 마드리드",
    "Atletico Madrid": "아틀레티코 마드리드",
    "Athletic Club": "아틀레틱 빌바오",
    "Real Sociedad": "레알 소시에다드",
    "Real Betis": "레알 베티스",
    "Villarreal CF": "비야레알",
    "Villarreal": "비야레알",
    "Sevilla FC": "세비야",
    "Sevilla": "세비야",
    "Valencia CF": "발렌시아",
    "Valencia": "발렌시아",
    "Girona FC": "지로나",
    "Celta Vigo": "셀타 비고",
    "RC Celta": "셀타 비고",
    "CA Osasuna": "오사수나",
    "RCD Mallorca": "마요르카",
    "Getafe CF": "헤타페",
    "RCD Espanyol": "에스파뇰",
    "Rayo Vallecano": "라요 바예카노",
    "Deportivo Alavés": "데포르티보 알라베스",
    "UD Las Palmas": "라스팔마스",
    "CD Leganés": "레가네스",
    "Real Valladolid": "레알 바야돌리드",
    # Serie A
    "AC Milan": "AC 밀란",
    "Milano FC": "AC 밀란",
    "Inter Milan": "인테르",
    "Lombardia FC": "인테르",
    "Atalanta": "아탈란타",
    "Bergamo Calcio": "아탈란타",
    "Juventus": "유벤투스",
    "Napoli": "나폴리",
    "SSC Napoli": "나폴리",
    "AS Roma": "AS 로마",
    "Roma": "AS 로마",
    "Lazio": "라치오",
    "Latium": "라치오",
    "Fiorentina": "피오렌티나",
    "ACF Fiorentina": "피오렌티나",
    "Bologna": "볼로냐",
    "Torino": "토리노",
    "Udinese": "우디네세",
    "Genoa": "제노아",
    "Cagliari": "칼리아리",
    "Como": "코모",
    "Parma": "파르마",
    "Hellas Verona": "헬라스 베로나",
    "Lecce": "레체",
    "Empoli": "엠폴리",
    "Monza": "몬차",
    "Venezia": "베네치아",
    # Bundesliga
    "FC Bayern München": "바이에른 뮌헨",
    "Bayern München": "바이에른 뮌헨",
    "Bayer 04 Leverkusen": "레버쿠젠",
    "Borussia Dortmund": "도르트문트",
    "RB Leipzig": "RB 라이프치히",
    "Eintracht Frankfurt": "프랑크푸르트",
    "VfB Stuttgart": "슈투트가르트",
    "VfL Wolfsburg": "볼프스부르크",
    "SC Freiburg": "프라이부르크",
    "Borussia M'gladbach": "묀헨글라트바흐",
    "M'gladbach": "묀헨글라트바흐",
    "TSG Hoffenheim": "호펜하임",
    "SV Werder Bremen": "베르더 브레멘",
    "Werder Bremen": "베르더 브레멘",
    "FC Augsburg": "아우크스부르크",
    "1. FSV Mainz 05": "마인츠 05",
    "1. FC Union Berlin": "우니온 베를린",
    "1. FC Heidenheim 1846": "하이덴하임",
    "VfL Bochum 1848": "보훔",
    "FC St. Pauli": "장크트파울리",
    "Holstein Kiel": "홀슈타인 킬",
    # Ligue 1
    "Paris SG": "파리 생제르맹",
    "PSG": "파리 생제르맹",
    "OM": "올랭피크 드 마르세유",
    "Olympique de Marseille": "올랭피크 드 마르세유",
    "OL": "올랭피크 리옹",
    "Olympique Lyonnais": "올랭피크 리옹",
    "AS Monaco": "AS 모나코",
    "LOSC Lille": "LOSC 릴",
    "Lille": "릴",
    "OGC Nice": "OGC 니스",
    "RC Lens": "RC 랑스",
    "Stade Rennais FC": "스타드 렌",
    "Stade Brestois 29": "스타드 브레스투아",
    "FC Nantes": "낭트",
    "RC Strasbourg Alsace": "스트라스부르",
    "Toulouse FC": "툴루즈",
    "Stade de Reims": "스타드 드 랭스",
    "Montpellier HSC": "몽펠리에",
    "AJ Auxerre": "오세르",
    "Angers SCO": "앙제",
    "AS Saint-Étienne": "생테티엔",
    "Havre AC": "르아브르",
    # Eredivisie / Portugal / Turkey / Saudi / Scotland
    "Ajax": "아약스",
    "PSV": "PSV 에인트호번",
    "Feyenoord": "페예노르트",
    "AZ": "AZ 알크마르",
    "FC Twente": "트벤테",
    "SL Benfica": "벤피카",
    "FC Porto": "포르투",
    "Sporting CP": "스포르팅 CP",
    "SC Braga": "브라가",
    "Galatasaray": "갈라타사라이",
    "Fenerbahçe": "페네르바체",
    "Beşiktaş": "베식타스",
    "Trabzonspor": "트라브존스포르",
    "Al Hilal": "알 힐랄",
    "Al Nassr": "알 나스르",
    "Al Ittihad": "알 이티하드",
    "Al Ahli": "알 아흘리",
    "Celtic": "셀틱",
    "Rangers": "레인저스",
    "Inter Miami CF": "인터 마이애미",
    "LAFC": "LAFC",
    "LA Galaxy": "LA 갤럭시",
}

# Common club token replacements for neat Koreanized club names
CLUB_TOKEN_MAP = {
    "FC": "FC",
    "CF": "CF",
    "SC": "SC",
    "AC": "AC",
    "AS": "AS",
    "SV": "SV",
    "VfL": "VfL",
    "VfB": "VfB",
    "RB": "RB",
    "SS": "SS",
    "SSC": "SSC",
    "UD": "UD",
    "CD": "CD",
    "RC": "RC",
    "RCD": "RCD",
    "SD": "SD",
    "AD": "AD",
    "CA": "CA",
    "SL": "SL",
    "US": "US",
    "AJ": "AJ",
    "OGC": "OGC",
    "OS": "OS",
    "SK": "SK",
    "NK": "NK",
    "FK": "FK",
    "AFC": "AFC",
    "United": "유나이티드",
    "Utd": "유나이티드",
    "City": "시티",
    "Town": "타운",
    "Athletic": "애슬레틱",
    "Wanderers": "원더러스",
    "Rovers": "로버스",
    "County": "카운티",
    "Albion": "앨비언",
    "Rangers": "레인저스",
    "Villa": "빌라",
    "Forest": "포레스트",
    "Palace": "팰리스",
    "Sporting": "스포르팅",
    "Real": "레알",
    "Club": "클럽",
    "Deportivo": "데포르티보",
    "Atletico": "아틀레티코",
    "Atlético": "아틀레티코",
    "Saint": "생",
    "Olympique": "올랭피크",
    "Stade": "스타드",
    "Union": "우니온",
    "Borussia": "보루시아",
    "Eintracht": "아인트라흐트",
    "Calcio": "칼초",
    "Inter": "인테르",
}

def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s)
    s = "".join(ch for ch in s if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", s.strip().lower())

# Korean Hangul Jamo composition helper for English/French fallback transliteration
CHO = ["ㄱ", "ㄲ", "ㄴ", "ㄷ", "ㄸ", "ㄹ", "ㅁ", "ㅂ", "ㅃ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅉ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
JUNG = ["ㅏ", "ㅐ", "ㅑ", "ㅒ", "ㅓ", "ㅔ", "ㅕ", "ㅖ", "ㅗ", "ㅘ", "ㅙ", "ㅚ", "ㅛ", "ㅜ", "ㅝ", "ㅞ", "ㅟ", "ㅠ", "ㅡ", "ㅢ", "ㅣ"]
JONG = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ", "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]
CHO_I = {c: i for i, c in enumerate(CHO)}
JUNG_I = {c: i for i, c in enumerate(JUNG)}
JONG_I = {c: i for i, c in enumerate(JONG)}

def syl(c: str, v: str, f: str = "") -> str:
    return chr(0xAC00 + CHO_I[c] * 588 + JUNG_I[v] * 28 + JONG_I.get(f, 0))

ENG_CLUSTER = [
    ("tion", "션"), ("sion", "션"), ("sch", "슈"), ("tch", "치"), ("ck", "크"),
    ("sh", "시"), ("ch", "치"), ("th", "스"), ("ph", "프"), ("qu", "쿠"),
    ("ng", "응"), ("gh", ""), ("kn", "나"), ("wr", "라"), ("ee", "이"),
    ("oo", "우"), ("ea", "이"), ("ou", "아우"), ("ow", "오우"), ("ai", "에이"),
    ("ay", "에이"), ("oi", "오이"), ("oy", "오이"), ("au", "오"), ("aw", "오"),
    ("er", "어"), ("ar", "아르"), ("or", "오르"), ("ir", "어"), ("ur", "어"),
]

CONS_MAP = {
    "b": "ㅂ", "c": "ㅋ", "d": "ㄷ", "f": "ㅍ", "g": "ㄱ", "h": "ㅎ",
    "j": "ㅈ", "k": "ㅋ", "l": "ㄹ", "m": "ㅁ", "n": "ㄴ", "p": "ㅍ",
    "q": "ㅋ", "r": "ㄹ", "s": "ㅅ", "t": "ㅌ", "v": "ㅂ", "w": "ㅇ",
    "x": "ㅋ", "y": "ㅇ", "z": "ㅈ",
}
VOWEL_MAP = {"a": "ㅏ", "e": "ㅔ", "i": "ㅣ", "o": "ㅗ", "u": "ㅜ", "y": "ㅣ"}
FINAL_MAP = {"m": "ㅁ", "n": "ㄴ", "l": "ㄹ", "k": "ㄱ", "p": "ㅂ", "t": "ㅅ", "d": "ㄷ", "b": "ㅂ", "g": "ㄱ"}

def roman_fallback(word: str) -> str:
    if not word:
        return ""
    if re.search(r"[가-힣]", word):
        return word
    if re.fullmatch(r"[A-Z0-9.]{1,4}", word):
        return word
    w = unicodedata.normalize("NFKD", word)
    w = "".join(ch for ch in w if not unicodedata.combining(ch)).lower()
    w = re.sub(r"[^a-z]", "", w)
    if not w:
        return word
    out = []
    i = 0
    while i < len(w):
        matched = False
        # Multi-char digraphs
        if i + 2 <= len(w):
            pair = w[i:i+2]
            if pair in ("ee", "ea"):
                out.append("이")
                i += 2
                continue
            if pair == "oo":
                out.append("우")
                i += 2
                continue
            if pair in ("ai", "ay"):
                out.append("에이")
                i += 2
                continue
            if pair == "ou":
                out.append("아우")
                i += 2
                continue
            if pair == "au":
                out.append("오")
                i += 2
                continue
            if pair == "er" and i + 2 == len(w):
                out.append("어")
                i += 2
                continue
            if pair in ("sh", "ch", "th", "ph"):
                c = {"sh": "ㅅ", "ch": "ㅊ", "th": "ㅅ", "ph": "ㅍ"}[pair]
                if i + 2 < len(w) and w[i+2] in VOWEL_MAP:
                    v = VOWEL_MAP[w[i+2]]
                    out.append(syl(c, v))
                    i += 3
                else:
                    out.append(syl(c, "ㅣ" if pair in ("sh", "ch") else "ㅡ"))
                    i += 2
                continue
        ch = w[i]
        if ch in VOWEL_MAP:
            out.append(syl("ㅇ", VOWEL_MAP[ch]))
            i += 1
        elif ch in CONS_MAP:
            c = CONS_MAP[ch]
            if i + 1 < len(w) and w[i+1] in VOWEL_MAP:
                v = VOWEL_MAP[w[i+1]]
                f = ""
                if i + 2 < len(w) and w[i+2] in ("m", "n", "l") and (i + 3 == len(w) or w[i+3] not in VOWEL_MAP):
                    f = FINAL_MAP[w[i+2]]
                    i += 3
                else:
                    i += 2
                out.append(syl(c, v, f))
            elif ch in ("m", "n", "l") and out and len(out[-1]) > 0:
                i += 1
                # try attaching batchim to previous syllable if open
                prev_ch = out[-1][-1]
                code = ord(prev_ch) - 0xAC00
                if 0 <= code < 11172 and code % 28 == 0:
                    out[-1] = out[-1][:-1] + chr(ord(prev_ch) + JONG_I[FINAL_MAP[ch]])
                else:
                    out.append(syl(c, "ㅡ"))
            else:
                out.append(syl(c, "ㅡ"))
                i += 1
        else:
            i += 1
    return "".join(out) or word

def translit_word(word: str, lang_code: str) -> str:
    if not word:
        return ""
    if re.search(r"[가-힣]", word):
        return word
    if re.fullmatch(r"[A-Z]{1,4}\.?", word) and len(word.replace(".", "")) <= 3:
        return word
    if word.isdigit():
        return word
    if lang_code in ("eng", "fra", "kor"):
        return roman_fallback(word)
    try:
        res = hangulize(word, lang_code)
        # If hangulize leaves raw latin chars, fall back cleanly
        if re.search(r"[A-Za-z]", res):
            return roman_fallback(word)
        return res
    except Exception:
        return roman_fallback(word)

def translit_name(text: str, lang_code: str, is_club: bool = False) -> str:
    if not text or re.search(r"[가-힣]", text):
        return text
    if is_club and text in CLUB_KO_OVERRIDES:
        return CLUB_KO_OVERRIDES[text]
    parts = re.split(r"(\s+|-)", text)
    out = []
    for part in parts:
        if not part or part.isspace() or part == "-":
            out.append(part)
            continue
        if is_club and part in CLUB_TOKEN_MAP:
            out.append(CLUB_TOKEN_MAP[part])
        else:
            out.append(translit_word(part, lang_code))
    return "".join(out)

PLAYER_KO_OVERRIDES = {
    "Kylian Mbappé": "킬리안 음바페",
    "Jude Bellingham": "주드 벨링엄",
    "Vini Jr.": "비니시우스 주니오르",
    "Vinícius Jr.": "비니시우스 주니오르",
    "Thibaut Courtois": "티보 쿠르투아",
    "Declan Rice": "데클런 라이스",
    "William Saliba": "윌리엄 살리바",
    "Bukayo Saka": "부카요 사카",
    "Martin Ødegaard": "마르틴 외데고르",
    "Harry Kane": "해리 케인",
    "Michael Olise": "마이클 올리세",
    "Joshua Kimmich": "요주아 키미히",
    "Jamal Musiala": "자말 무시알라",
    "Ousmane Dembélé": "우스만 뎀벨레",
    "Khvicha Kvaratskhelia": "흐비차 크바라츠헬리아",
    "Willian Pacho": "윌리안 파초",
    "Erling Haaland": "엘링 홀란",
    "Kevin De Bruyne": "케빈 더 브라위너",
    "Phil Foden": "필 포든",
    "Rodri": "로드리",
    "Mohamed Salah": "모하메드 살라",
    "Virgil van Dijk": "버질 판 데이크",
    "Trent Alexander-Arnold": "트렌트 알렉산더아놀드",
    "Alisson": "알리송",
    "Cole Palmer": "콜 파머",
    "Bruno Fernandes": "브루누 페르난데스",
    "Marcus Rashford": "마커스 래시포드",
    "Lamine Yamal": "라민 야말",
    "Robert Lewandowski": "로베르트 레반도프스키",
    "Pedri": "페드리",
    "Gavi": "가비",
    "Raphinha": "하피냐",
    "Frenkie de Jong": "프렝키 더 용",
    "Florian Wirtz": "플로리안 비르츠",
    "Antoine Griezmann": "앙투안 그리즈만",
    "Cristiano Ronaldo": "크리스티아누 호날두",
    "Lionel Messi": "리오넬 메시",
    "Neymar Jr": "네이마르",
    "Neymar": "네이마르",
    "Son Heung Min": "손흥민",
    "Lee Kang In": "이강인",
    "Kim Min Jae": "김민재",
    "Hwang Hee Chan": "황희찬",
    "Cho Gue Sung": "조규성",
    "Paik Seung Ho": "백승호",
    "Yang Min Hyeok": "양민혁",
    "Bae Jun Ho": "배준호",
    "Hwang In Beom": "황인범",
    "Seol Young Woo": "설영우",
    "Jo Hyeon Woo": "조현우",
    "Lee Jae Sung": "이재성",
    "Jeong Woo Yeong": "정우영",
    "Oh Hyeon Gyu": "오현규",
    "Achraf Hakimi": "아슈라프 하키미",
    "Marquinhos": "마르키뉴스",
    "Gianluigi Donnarumma": "잔루이지 돈나룸마",
    "Mike Maignan": "마이크 메냥",
    "Theo Hernández": "테오 에르난데스",
    "Rafael Leão": "하파엘 레앙",
    "Christian Pulisic": "크리스티안 풀리식",
    "Victor Osimhen": "빅터 오시멘",
    "Rúben Dias": "후벵 디아스",
    "Bernardo Silva": "베르나르두 실바",
    "Joško Gvardiol": "요슈코 그바르디올",
    "Alexis Mac Allister": "알렉시스 맥 알리스터",
    "Dominik Szoboszlai": "도미니크 소보슬라이",
    "Alexander Isak": "알렉산더 이삭",
    "Bruno Guimarães": "브루누 기마랑이스",
    "Heung Min Son": "손흥민",
    "Eduardo Camavinga": "에두아르도 카마빙가",
    "Aurélien Tchouaméni": "오렐리앙 추아메니",
    "Antonio Rüdiger": "안토니오 뤼디거",
    "Éder Militão": "에데르 밀리탕",
    "Dani Carvajal": "다니 카르바할",
    "Luka Modrić": "루카 모드리치",
    "Toni Kroos": "토니 크로스",
    "Julián Alvarez": "훌리안 알바레스",
    "Enzo Fernández": "엔소 페르난데스",
    "Moisés Caicedo": "모이세스 카이세도",
    "Eberechi Eze": "에베레치 에제",
    "Ollie Watkins": "올리 왓킨스",
    "Emiliano Martínez": "에밀리아노 마르티네스",
}

def main():
    # 1. Load & index ENTIRE players.csv (all 17,850 rows, all 60 columns!)
    by_name_club = {}
    by_name = {}
    full_records = {}
    total_rows = 0

    with CSV_PATH.open("r", encoding="utf-8") as f:
        reader = csv.reader(f)
        for row in reader:
            if len(row) < 20:
                continue
            total_rows += 1
            pid = row[0].strip()
            common = row[1].strip()
            first = row[2].strip()
            last = row[3].strip()
            ovr = int(row[4]) if row[4].strip().isdigit() else 0
            pos = row[5].strip()
            alt_pos = row[6].strip()
            club = row[7].strip()
            league = row[8].strip()
            nat = row[9].strip()
            foot = row[11].strip()
            wf = int(row[12]) if row[12].strip().isdigit() else 3
            sm = int(row[13]) if row[13].strip().isdigit() else 3
            birth = row[16].strip()
            playstyles = [s.strip() for s in row[17].split(",") if s.strip()]
            display = common if common else f"{first} {last}".strip()

            rec = {
                "id": pid,
                "name": display,
                "first": first,
                "last": last,
                "ovr": ovr,
                "pos": pos,
                "alt": alt_pos,
                "club": club,
                "league": league,
                "nat": nat,
                "foot": foot,
                "wf": wf,
                "sm": sm,
                "birth": birth,
                "ps": playstyles,
                "rawStats": row[18:58],
            }
            full_records[pid] = rec
            kn = norm(display)
            kc = norm(club)
            by_name_club[(kn, kc)] = rec
            if kn not in by_name or ovr > by_name[kn]["ovr"]:
                by_name[kn] = rec
            if common:
                by_name_club[(norm(common), kc)] = rec
                if norm(common) not in by_name or ovr > by_name[norm(common)]["ovr"]:
                    by_name[norm(common)] = rec

    print(f"Loaded {total_rows} players from players.csv")
    FULL_INDEX_PATH.write_text(json.dumps(full_records, ensure_ascii=False), encoding="utf-8")
    print(f"Saved full player archive -> {FULL_INDEX_PATH} ({FULL_INDEX_PATH.stat().st_size // 1024} KB)")

    # 2. Enrich & Hangulize src/data/clubs.json
    data = json.loads(CLUBS_PATH.read_text(encoding="utf-8"))
    clubs_translated = 0
    players_translated = 0
    players_matched_nat = 0

    for c in data["clubs"]:
        lg = c["league"]
        lg_lang = LEAGUE_TO_LANG.get(lg, "eng")

        # Club Korean name
        if c["name"] in CLUB_KO_OVERRIDES:
            c["ko"] = CLUB_KO_OVERRIDES[c["name"]]
            clubs_translated += 1
        elif not re.search(r"[가-힣]", c.get("ko", "")):
            c["ko"] = translit_name(c["name"], lg_lang, is_club=True)
            clubs_translated += 1

        kc = norm(c["name"])
        for p in c["players"]:
            orig_name = p[0]
            kn = norm(orig_name)
            rec = by_name_club.get((kn, kc)) or by_name.get(kn)
            nat = rec["nat"] if rec else ""
            if nat:
                players_matched_nat += 1

            # Choose exact hangulize language from REAL nationality!
            lang = NAT_TO_HANGULIZE.get(nat, None)
            if not lang:
                if nat in ("Korea Republic", "Korea DPR"):
                    lang = "kor"
                elif nat == "France":
                    lang = "fra"
                elif nat in ("England", "Scotland", "Northern Ireland", "Republic of Ireland", "United States", "Australia", "Canada", "New Zealand"):
                    lang = "eng"
                else:
                    lang = lg_lang

            if orig_name in PLAYER_KO_OVERRIDES:
                ko_name = PLAYER_KO_OVERRIDES[orig_name]
            elif lg != "K League 1" or not re.search(r"[가-힣]", orig_name):
                ko_name = translit_name(orig_name, lang, is_club=False)
            else:
                ko_name = orig_name
            players_translated += 1

            # Append [koName, nationality] safely without breaking indices 0..10
            if len(p) >= 13:
                p[11] = ko_name
                p[12] = nat
            elif len(p) == 12:
                p[11] = ko_name
                p.append(nat)
            else:
                p.append(ko_name)
                p.append(nat)

    CLUBS_PATH.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Updated clubs.json: clubs={clubs_translated}, players={players_translated}, matched_nat={players_matched_nat}")

    # 3. Print samples
    for target in ("Arsenal", "Real Madrid", "Inter Milan", "FC Bayern München", "Paris SG"):
        c = next((x for x in data["clubs"] if x["name"] == target), None)
        if c:
            print(f"\n[{c['name']} -> {c['ko']}]")
            for p in c["players"][:5]:
                print(f"  {p[0]} -> {p[11]} ({p[12] or 'N/A'})")

if __name__ == "__main__":
    main()
