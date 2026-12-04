from __future__ import annotations

from dataclasses import dataclass
import re


@dataclass(frozen=True)
class PolityMeta:
    name: str
    polity_type: str = "state"
    start_year: int | None = None
    end_year: int | None = None
    cow_code: int | None = None
    wikidata_qid: str | None = None
    predecessor: str | None = None


# Canonical regime-era polities with historical lifespans, identifiers, and predecessor lineage
POLITY_CATALOG: dict[str, PolityMeta] = {
    # Americas
    "United States": PolityMeta("United States", "state", 1776, None, 2, "Q30", "Thirteen Colonies"),
    "Confederate States of America": PolityMeta("Confederate States of America", "rebel", 1861, 1865, None, "Q81931", "United States"),
    "Canada": PolityMeta("Canada", "state", 1867, None, 20, "Q16", "United Kingdom"),
    "Mexico": PolityMeta("Mexico", "state", 1821, None, 70, "Q96", "Spanish Empire"),
    "Aztec Empire": PolityMeta("Aztec Empire", "state", 1428, 1521, None, "Q12542", None),
    "Inca Empire": PolityMeta("Inca Empire", "state", 1438, 1533, None, "Q28573", None),
    "Empire of Brazil": PolityMeta("Empire of Brazil", "state", 1822, 1889, 140, "Q217230", "Kingdom of Portugal"),
    "Brazil": PolityMeta("Brazil", "state", 1889, None, 140, "Q155", "Empire of Brazil"),
    "Argentina": PolityMeta("Argentina", "state", 1816, None, 160, "Q414", "Spanish Empire"),
    "Paraguay": PolityMeta("Paraguay", "state", 1811, None, 150, "Q733", "Spanish Empire"),
    "Uruguay": PolityMeta("Uruguay", "state", 1828, None, 165, "Q77", None),
    "Chile": PolityMeta("Chile", "state", 1818, None, 155, "Q298", "Spanish Empire"),
    "Peru": PolityMeta("Peru", "state", 1821, None, 135, "Q419", "Spanish Empire"),
    "Colombia": PolityMeta("Colombia", "state", 1819, None, 100, "Q739", "Spanish Empire"),
    # British Isles
    "Kingdom of England": PolityMeta("Kingdom of England", "state", 927, 1707, None, "Q179876", None),
    "Kingdom of Scotland": PolityMeta("Kingdom of Scotland", "state", 843, 1707, None, "Q230791", None),
    "Kingdom of Great Britain": PolityMeta("Kingdom of Great Britain", "state", 1707, 1800, 200, "Q161885", "Kingdom of England"),
    "United Kingdom": PolityMeta("United Kingdom", "state", 1801, None, 200, "Q145", "Kingdom of Great Britain"),
    # France
    "Kingdom of France": PolityMeta("Kingdom of France", "state", 987, 1792, 220, "Q70972", None),
    "French First Republic": PolityMeta("French First Republic", "state", 1792, 1804, 220, "Q58296", "Kingdom of France"),
    "First French Empire": PolityMeta("First French Empire", "state", 1804, 1815, 220, "Q71084", "French First Republic"),
    "Kingdom of France (Restoration)": PolityMeta("Kingdom of France (Restoration)", "state", 1815, 1848, 220, "Q58326", "First French Empire"),
    "Second French Empire": PolityMeta("Second French Empire", "state", 1852, 1870, 220, "Q71092", "Kingdom of France (Restoration)"),
    "French Third Republic": PolityMeta("French Third Republic", "state", 1870, 1940, 220, "Q70802", "Second French Empire"),
    "Free France": PolityMeta("Free France", "state", 1940, 1944, None, "Q152582", "French Third Republic"),
    "France": PolityMeta("France", "state", 1944, None, 220, "Q142", "Free France"),
    # Iberia & Low Countries
    "Crown of Castile": PolityMeta("Crown of Castile", "state", 1230, 1516, None, "Q179293", None),
    "Spanish Empire": PolityMeta("Spanish Empire", "state", 1492, 1898, 230, "Q80702", "Crown of Castile"),
    "Second Spanish Republic": PolityMeta("Second Spanish Republic", "state", 1931, 1939, 230, "Q178038", "Spanish Empire"),
    "Nationalist Spain": PolityMeta("Nationalist Spain", "rebel", 1936, 1939, None, "Q1770875", None),
    "Spain": PolityMeta("Spain", "state", 1812, None, 230, "Q29", "Spanish Empire"),
    "Kingdom of Portugal": PolityMeta("Kingdom of Portugal", "state", 1139, 1910, 235, "Q45670", None),
    "Portugal": PolityMeta("Portugal", "state", 1910, None, 235, "Q45", "Kingdom of Portugal"),
    "Dutch Republic": PolityMeta("Dutch Republic", "state", 1581, 1795, 210, "Q170072", None),
    "Netherlands": PolityMeta("Netherlands", "state", 1815, None, 210, "Q55", "Dutch Republic"),
    "Belgium": PolityMeta("Belgium", "state", 1830, None, 211, "Q31", "Netherlands"),
    # Germany & Central Europe
    "Holy Roman Empire (Habsburg)": PolityMeta("Holy Roman Empire (Habsburg)", "state", 962, 1806, None, "Q12548", None),
    "Kingdom of Prussia": PolityMeta("Kingdom of Prussia", "state", 1701, 1871, 255, "Q27306", None),
    "German Empire": PolityMeta("German Empire", "state", 1871, 1918, 255, "Q43287", "Kingdom of Prussia"),
    "Weimar Republic": PolityMeta("Weimar Republic", "state", 1919, 1933, 255, "Q41304", "German Empire"),
    "Nazi Germany": PolityMeta("Nazi Germany", "state", 1933, 1945, 255, "Q7318", "Weimar Republic"),
    "Germany": PolityMeta("Germany", "state", 1949, None, 255, "Q183", "Nazi Germany"),
    "Habsburg Monarchy": PolityMeta("Habsburg Monarchy", "state", 1526, 1804, 300, "Q153136", "Holy Roman Empire (Habsburg)"),
    "Austrian Empire": PolityMeta("Austrian Empire", "state", 1804, 1867, 300, "Q131964", "Habsburg Monarchy"),
    "Austria-Hungary": PolityMeta("Austria-Hungary", "state", 1867, 1918, 300, "Q28513", "Austrian Empire"),
    "Austria": PolityMeta("Austria", "state", 1918, None, 305, "Q40", "Austria-Hungary"),
    "Poland-Lithuania": PolityMeta("Poland-Lithuania", "state", 1569, 1795, None, "Q172107", None),
    "Poland": PolityMeta("Poland", "state", 1918, None, 290, "Q36", "Poland-Lithuania"),
    # Italy & Classical Mediterranean
    "Roman Republic": PolityMeta("Roman Republic", "state", -509, -27, None, "Q17167", None),
    "Roman Empire": PolityMeta("Roman Empire", "state", -27, 476, None, "Q2277", "Roman Republic"),
    "Byzantine Empire": PolityMeta("Byzantine Empire", "state", 330, 1453, None, "Q12544", "Roman Empire"),
    "Carthaginian Empire": PolityMeta("Carthaginian Empire", "state", -814, -146, None, "Q2429397", None),
    "Republic of Venice": PolityMeta("Republic of Venice", "state", 697, 1797, None, "Q4948", None),
    "Kingdom of Sardinia": PolityMeta("Kingdom of Sardinia", "state", 1720, 1861, 325, "Q165154", None),
    "Kingdom of Italy": PolityMeta("Kingdom of Italy", "state", 1861, 1946, 325, "Q172579", "Kingdom of Sardinia"),
    "Italy": PolityMeta("Italy", "state", 1946, None, 325, "Q38", "Kingdom of Italy"),
    "Greece": PolityMeta("Greece", "state", 1821, None, 350, "Q41", None),
    # Nordic & Eastern Europe / Russia
    "Swedish Empire": PolityMeta("Swedish Empire", "state", 1611, 1721, 380, "Q83091", None),
    "Sweden": PolityMeta("Sweden", "state", 1523, None, 380, "Q34", "Swedish Empire"),
    "Denmark": PolityMeta("Denmark", "state", 965, None, 390, "Q35", None),
    "Finland": PolityMeta("Finland", "state", 1917, None, 375, "Q33", None),
    "Grand Duchy of Moscow": PolityMeta("Grand Duchy of Moscow", "state", 1283, 1547, None, "Q170770", "Kievan Rus'"),
    "Tsardom of Russia": PolityMeta("Tsardom of Russia", "state", 1547, 1721, None, "Q186096", "Grand Duchy of Moscow"),
    "Russian Empire": PolityMeta("Russian Empire", "state", 1721, 1917, 365, "Q34266", "Tsardom of Russia"),
    "Soviet Russia (Red Army)": PolityMeta("Soviet Russia (Red Army)", "state", 1917, 1922, 365, "Q2184", "Russian Empire"),
    "Soviet Union": PolityMeta("Soviet Union", "state", 1922, 1991, 365, "Q15180", "Soviet Russia (Red Army)"),
    "Russian Federation": PolityMeta("Russian Federation", "state", 1991, None, 365, "Q159", "Soviet Union"),
    "Ukraine": PolityMeta("Ukraine", "state", 1991, None, 369, "Q212", "Soviet Union"),
    # Middle East & North Africa
    "Achaemenid Empire": PolityMeta("Achaemenid Empire", "state", -550, -330, None, "Q389688", None),
    "Sasanian Empire": PolityMeta("Sasanian Empire", "state", 224, 651, None, "Q83891", "Achaemenid Empire"),
    "Safavid Iran": PolityMeta("Safavid Iran", "state", 1501, 1736, None, "Q161205", None),
    "Qajar Iran": PolityMeta("Qajar Iran", "state", 1789, 1925, 630, "Q63158027", "Safavid Iran"),
    "Iran": PolityMeta("Iran", "state", 1925, None, 630, "Q794", "Qajar Iran"),
    "Abbasid Caliphate": PolityMeta("Abbasid Caliphate", "state", 750, 1258, None, "Q12536", None),
    "Seljuk Empire": PolityMeta("Seljuk Empire", "state", 1037, 1194, None, "Q3708094", None),
    "Ayyubid Sultanate": PolityMeta("Ayyubid Sultanate", "state", 1171, 1260, None, "Q180114", None),
    "Mamluk Sultanate": PolityMeta("Mamluk Sultanate", "state", 1250, 1517, None, "Q282428", "Ayyubid Sultanate"),
    "Ottoman Empire": PolityMeta("Ottoman Empire", "state", 1299, 1922, 640, "Q12560", "Seljuk Empire"),
    "Turkey": PolityMeta("Turkey", "state", 1923, None, 640, "Q43", "Ottoman Empire"),
    "Egypt": PolityMeta("Egypt", "state", 1922, None, 651, "Q79", "Ottoman Empire"),
    "Israel": PolityMeta("Israel", "state", 1948, None, 666, "Q801", None),
    "Iraq": PolityMeta("Iraq", "state", 1932, None, 645, "Q796", "Ottoman Empire"),
    "Syria": PolityMeta("Syria", "state", 1946, None, 652, "Q858", "Ottoman Empire"),
    "Saudi Arabia": PolityMeta("Saudi Arabia", "state", 1932, None, 670, "Q851", None),
    # East, South & Central Asia
    "Mongol Empire": PolityMeta("Mongol Empire", "state", 1206, 1368, None, "Q12557", None),
    "Tang Dynasty": PolityMeta("Tang Dynasty", "state", 618, 907, None, "Q9683", None),
    "Song Dynasty": PolityMeta("Song Dynasty", "state", 960, 1279, None, "Q7462", "Tang Dynasty"),
    "Yuan Dynasty": PolityMeta("Yuan Dynasty", "state", 1271, 1368, None, "Q7313", "Mongol Empire"),
    "Ming Dynasty": PolityMeta("Ming Dynasty", "state", 1368, 1644, None, "Q9903", "Yuan Dynasty"),
    "Qing Dynasty": PolityMeta("Qing Dynasty", "state", 1644, 1912, 710, "Q8733", "Ming Dynasty"),
    "Republic of China": PolityMeta("Republic of China", "state", 1912, None, 713, "Q13426199", "Qing Dynasty"),
    "People's Republic of China": PolityMeta("People's Republic of China", "state", 1949, None, 710, "Q148", "Republic of China"),
    "Joseon Korea": PolityMeta("Joseon Korea", "state", 1392, 1897, 730, "Q28179", None),
    "North Korea": PolityMeta("North Korea", "state", 1948, None, 731, "Q423", "Joseon Korea"),
    "South Korea": PolityMeta("South Korea", "state", 1948, None, 732, "Q884", "Joseon Korea"),
    "Tokugawa Shogunate": PolityMeta("Tokugawa Shogunate", "state", 1603, 1868, 740, "Q205662", None),
    "Empire of Japan": PolityMeta("Empire of Japan", "state", 1868, 1947, 740, "Q188712", "Tokugawa Shogunate"),
    "Japan": PolityMeta("Japan", "state", 1947, None, 740, "Q17", "Empire of Japan"),
    "Mughal Empire": PolityMeta("Mughal Empire", "state", 1526, 1857, None, "Q33296", None),
    "British Raj": PolityMeta("British Raj", "state", 1858, 1947, None, "Q129286", "Mughal Empire"),
    "India": PolityMeta("India", "state", 1947, None, 750, "Q668", "British Raj"),
    "Pakistan": PolityMeta("Pakistan", "state", 1947, None, 770, "Q843", "British Raj"),
    "North Vietnam": PolityMeta("North Vietnam", "state", 1945, 1976, 816, "Q172640", None),
    "South Vietnam": PolityMeta("South Vietnam", "state", 1955, 1975, 817, "Q180573", None),
    "Vietnam": PolityMeta("Vietnam", "state", 1976, None, 816, "Q881", "North Vietnam"),
}


# Pure naming aliases (independent of era) -> canonical name
EXACT_POLITY_ALIASES: dict[str, str] = {
    "united states of america": "United States",
    "usa": "United States",
    "u.s.": "United States",
    "u.s.a.": "United States",
    "us": "United States",
    "united states (union)": "United States",
    "united states (un command)": "United States",
    "united states armed forces": "United States",
    "united states air force": "United States",
    "united states army": "United States",
    "united states navy": "United States",
    "united kingdom of great britain and ireland": "United Kingdom",
    "united kingdom of great britain and northern ireland": "United Kingdom",
    "british empire": "United Kingdom",
    "britain": "United Kingdom",
    "uk": "United Kingdom",
    "ussr": "Soviet Union",
    "union of soviet socialist republics": "Soviet Union",
    "soviet russia": "Soviet Russia (Red Army)",
    "russian sfsr": "Soviet Russia (Red Army)",
    "imperial russian army": "Russian Empire",
    "muscovy": "Grand Duchy of Moscow",
    "china (prc)": "People's Republic of China",
    "prc": "People's Republic of China",
    "peoples republic of china": "People's Republic of China",
    "republic of china (kuomintang)": "Republic of China",
    "nationalist china": "Republic of China",
    "fascist italy": "Kingdom of Italy",
    "german reich": "Nazi Germany",
    "third reich": "Nazi Germany",
    "german federal republic": "Germany",
    "west germany": "Germany",
    "holy roman empire": "Holy Roman Empire (Habsburg)",
    "austria hungary": "Austria-Hungary",
    "austro-hungarian empire": "Austria-Hungary",
    "ba'athist iraq": "Iraq",
    "syrian arab republic (assad)": "Syria",
    "syrian arab republic": "Syria",
    "democratic republic of vietnam": "North Vietnam",
    "vietnam, democratic republic of": "North Vietnam",
    "republic of vietnam": "South Vietnam",
    "vietnam, republic of": "South Vietnam",
    "national liberation front of south vietnam": "Viet Cong",
    "korea, north": "North Korea",
    "democratic people's republic of korea": "North Korea",
    "dprk": "North Korea",
    "korea, south": "South Korea",
    "republic of korea": "South Korea",
    "rok": "South Korea",
    "joseon": "Joseon Korea",
    "choson": "Joseon Korea",
    "ancient rome": "Roman Republic",
    "ancient carthage": "Carthaginian Empire",
    "carthage": "Carthaginian Empire",
    "persia": "Iran",
    "myanmar (burma)": "Myanmar",
    "burma": "Myanmar",
    "dr congo (zaire)": "Democratic Republic of the Congo",
    "zaire": "Democratic Republic of the Congo",
    "congo, democratic republic of": "Democratic Republic of the Congo",
    "dr congo": "Democratic Republic of the Congo",
    "bosnia-herzegovina": "Bosnia and Herzegovina",
    "yugoslavia (serbia)": "Yugoslavia",
    "yugoslavia/serbia": "Yugoslavia",
    "sardinia/piedmont": "Kingdom of Sardinia",
    "turkey/ottoman empire/egypt": "Ottoman Empire",
    "state of oman/free oman": "Oman",
    "is": "Islamic State (ISIS)",
    "isis": "Islamic State (ISIS)",
    "isil": "Islamic State (ISIS)",
    "islamic state": "Islamic State (ISIS)",
    "tadjikistan": "Tajikistan",
    "czechoslovakia": "Czechoslovakia",
    "rumania": "Romania",
}

INVALID_POLITY_SUBSTRINGS = (
    "list of people",
    "category:",
    "wikipedia:",
    "template:",
    "irregular forces during",
)

GOV_PREFIX_RE = re.compile(r"^government of (?:the )?", re.I)
PAREN_ALT_RE = re.compile(r"\s*\(([^)]+)\)\s*$")


def normalize_polity_name(raw_name: str, conflict_year: int | None = None) -> str:
    """Normalize UCDP/COW/Brecke/Wikidata actor strings into canonical historical regime polities."""
    if not raw_name:
        return ""
    s = raw_name.strip(" ?;.,-")
    if not s or s.isdigit() or re.match(r"^\d+[-–/]\d+$", s):
        return ""
    low_check = s.lower()
    if any(bad in low_check for bad in INVALID_POLITY_SUBSTRINGS):
        return ""
    # Strip UCDP 'Government of ...' wrapper
    if GOV_PREFIX_RE.match(s):
        s = GOV_PREFIX_RE.sub("", s).strip()

    low = s.lower()
    # Handle UCDP 'Russia (Soviet Union)' era-dependently
    if low in ("russia (soviet union)", "russia / soviet union"):
        if conflict_year is not None:
            if 1922 <= conflict_year <= 1991:
                return "Soviet Union"
            if 1917 <= conflict_year <= 1921:
                return "Soviet Russia (Red Army)"
            if conflict_year >= 1992:
                return "Russian Federation"
            return "Russian Empire"
        return "Soviet Union"

    if low in EXACT_POLITY_ALIASES:
        s = EXACT_POLITY_ALIASES[low]
        low = s.lower()

    # Era-aware historical regime resolution for generic country names in COW / Brecke / Wikidata
    if conflict_year is not None:
        if low == "italy":
            if 1861 <= conflict_year <= 1946:
                return "Kingdom of Italy"
            if conflict_year > 1946:
                return "Italy"
        elif low == "germany":
            if 1871 <= conflict_year <= 1918:
                return "German Empire"
            if 1919 <= conflict_year <= 1932:
                return "Weimar Republic"
            if 1933 <= conflict_year <= 1945:
                return "Nazi Germany"
            if conflict_year > 1945:
                return "Germany"
        elif low == "prussia":
            if 1701 <= conflict_year <= 1871:
                return "Kingdom of Prussia"
        elif low == "russia":
            if 1283 <= conflict_year < 1547:
                return "Grand Duchy of Moscow"
            if 1547 <= conflict_year < 1721:
                return "Tsardom of Russia"
            if 1721 <= conflict_year <= 1917:
                return "Russian Empire"
            if 1918 <= conflict_year <= 1921:
                return "Soviet Russia (Red Army)"
            if 1922 <= conflict_year <= 1991:
                return "Soviet Union"
            if conflict_year >= 1992:
                return "Russian Federation"
        elif low == "france":
            if conflict_year < 1792:
                return "Kingdom of France"
            if 1792 <= conflict_year <= 1803:
                return "French First Republic"
            if 1804 <= conflict_year <= 1815:
                return "First French Empire"
            if 1816 <= conflict_year <= 1848:
                return "Kingdom of France (Restoration)"
            if 1852 <= conflict_year <= 1870:
                return "Second French Empire"
            if 1871 <= conflict_year <= 1940:
                return "French Third Republic"
            return "France"
        elif low in ("england", "great britain", "united kingdom"):
            if low == "england" and conflict_year < 1707:
                return "Kingdom of England"
            if 1707 <= conflict_year <= 1800:
                return "Kingdom of Great Britain"
            if conflict_year >= 1801:
                return "United Kingdom"
        elif low == "spain":
            if 1492 <= conflict_year <= 1808:
                return "Spanish Empire"
            return "Spain"
        elif low == "portugal":
            if 1139 <= conflict_year <= 1910:
                return "Kingdom of Portugal"
            return "Portugal"
        elif low in ("austria", "habsburg empire"):
            if conflict_year < 1804:
                return "Habsburg Monarchy"
            if 1804 <= conflict_year <= 1866:
                return "Austrian Empire"
            if 1867 <= conflict_year <= 1918:
                return "Austria-Hungary"
            return "Austria"
        elif low in ("turkey", "ottoman"):
            if conflict_year <= 1922:
                return "Ottoman Empire"
            return "Turkey"
        elif low == "china":
            if 618 <= conflict_year <= 907:
                return "Tang Dynasty"
            if 960 <= conflict_year <= 1279:
                return "Song Dynasty"
            if 1279 < conflict_year < 1368:
                return "Yuan Dynasty"
            if 1368 <= conflict_year < 1644:
                return "Ming Dynasty"
            if 1644 <= conflict_year <= 1911:
                return "Qing Dynasty"
            if 1912 <= conflict_year <= 1948:
                return "Republic of China"
            if conflict_year >= 1949:
                return "People's Republic of China"
        elif low == "japan":
            if 1603 <= conflict_year < 1868:
                return "Tokugawa Shogunate"
            if 1868 <= conflict_year <= 1945:
                return "Empire of Japan"
            if conflict_year > 1945:
                return "Japan"
        elif low in ("iran", "persia"):
            if 1501 <= conflict_year <= 1736:
                return "Safavid Iran"
            if 1789 <= conflict_year <= 1925:
                return "Qajar Iran"
            if conflict_year > 1925:
                return "Iran"
        elif low == "ancient rome":
            return "Roman Republic" if conflict_year < -27 else "Roman Empire"

    return s
