from __future__ import annotations

import hashlib
import math
import re
from typing import Any

import psycopg
from rich.console import Console

from etl.models import classify_region

console = Console()

# Known coarse macro-region / ocean placeholder centroids to audit & refine
COARSE_CENTROIDS: set[tuple[int, int]] = {
    (104, 31),   # COW Asia
    (44, 29),    # COW/UCDP Middle East
    (21, 4),     # COW Africa
    (21, 2),     # UCDP Africa
    (-98, 39),   # COW/Brecke Western Hemisphere
    (-64, -16),  # Brecke South America
    (14, 49),    # COW Europe
    (15, 48),    # UCDP Europe
    (10, 48),    # Brecke Western Europe
    (32, 50),    # Brecke Eastern Europe
    (44, 33),    # Brecke Middle East
    (8, 32),     # Brecke North Africa
    (2, 11),     # Brecke West Africa
    (36, -4),    # Brecke East/Southern Africa
    (68, 41),    # Brecke Central Asia
    (78, 22),    # Brecke South Asia
    (106, 12),   # Brecke Southeast Asia
    (114, 34),   # Brecke East Asia
    (95, 24),    # UCDP Asia
    (-75, 8),    # UCDP Americas
    (135, -24),  # COW Oceania
    (18, 32),    # COW/Brecke Global
    (-160, 0),   # Pacific Ocean
    (-130, -45), # South Pacific
    (-30, 0),    # Mid-Atlantic
    (-105, 47),  # North America centroid
    (-100, 50),  # North America centroid
}

# Comprehensive 220+ country, historical region, and conflict-zone gazetteer: (pattern, lon, lat, label)
# Ordered from more specific sub-regions/historical names to broader country names
PLACE_GAZETTEER: list[tuple[str, float, float, str]] = [
    # Specific conflict zones & historical regions first
    (r"\bkashmir\b|\bjammu\b", 74.8, 34.1, "Kashmir"),
    (r"\btaiwan\b|\bformosa\b|\bquemoy\b|\bmatsu\b", 120.96, 23.7, "Taiwan Strait"),
    (r"\btibet\b|\blhasa\b", 91.1, 29.65, "Tibet"),
    (r"\bxinjiang\b|\beastern turkestan\b|\buyghur\b", 87.6, 43.8, "Xinjiang"),
    (r"\bmanchuria\b|\bmanchukuo\b", 125.3, 43.9, "Manchuria"),
    (r"\bchechnya\b|\bchechen\b|\bgrozny\b|\bmurid\b|\bdagestan\b|\bcaucasus\b", 45.7, 43.3, "North Caucasus"),
    (r"\bnagorno[- ]?karabakh\b|\bartsakh\b|\bkarabakh\b", 46.75, 39.82, "Nagorno-Karabakh"),
    (r"\babkhazia\b|\bsouth ossetia\b", 41.0, 43.0, "Caucasus"),
    (r"\bcrimea\b|\bsevastopol\b", 34.1, 44.95, "Crimea"),
    (r"\bdonbas\b|\bnovorossiya\b|\bdonetsk\b|\bluhansk\b", 37.8, 48.0, "Eastern Ukraine"),
    (r"\btransnistria\b|\bdniester\b", 29.6, 46.84, "Transnistria"),
    (r"\bkosovo\b|\bpristina\b", 21.16, 42.66, "Kosovo"),
    (r"\bbosnia\b|\bherzegovina\b|\bsarajevo\b", 18.4, 43.85, "Bosnia and Herzegovina"),
    (r"\bcroatia\b|\bcroatian\b|\bslavonia\b|\bkrajina\b", 15.98, 45.81, "Croatia"),
    (r"\bcrete\b|\bcretan\b", 24.9, 35.24, "Crete"),
    (r"\bcyprus\b|\bcypriot\b", 33.38, 35.18, "Cyprus"),
    (r"\bkurd\w*\b|\bkurdistan\b", 44.0, 36.2, "Kurdistan"),
    (r"\bgaza\b|\bwest bank\b|\bpalestin\w*\b", 35.2, 31.8, "Palestine / Levant"),
    (r"\bsinai\b|\bsuez\b", 33.6, 29.6, "Sinai Peninsula"),
    (r"\bgolan\b|\bsidon\b|\bdamascus\b", 36.2, 33.4, "Levant"),
    (r"\bdarfur\b", 25.3, 13.6, "Darfur, Sudan"),
    (r"\bbiafra\b", 7.5, 5.5, "Biafra, Nigeria"),
    (r"\bkatanga\b|\bkivu\b|\bkongo\b", 27.5, -10.5, "DR Congo"),
    (r"\btigray\b|\bogaden\b", 39.5, 13.5, "Ethiopia"),
    (r"\bcabinda\b", 12.2, -5.55, "Cabinda, Angola"),
    (r"\bwestern sahara\b|\bpolisario\b", -13.2, 24.2, "Western Sahara"),
    (r"\baceh\b|\bsumatra\b", 95.3, 5.55, "Aceh, Indonesia"),
    (r"\bbali\b|\bbalinese\b", 115.2, -8.4, "Bali, Indonesia"),
    (r"\bjava\b|\bjavanese\b", 110.4, -7.5, "Java, Indonesia"),
    (r"\beast timor\b|\btimor-leste\b", 125.6, -8.56, "Timor-Leste"),
    (r"\bwest papua\b|\bpapua\b|\birian\b", 138.0, -4.0, "Papua"),
    (r"\bmindanao\b|\bmoro\b", 124.2, 7.2, "Mindanao, Philippines"),
    (r"\bshan\b|\bkaren\b|\bkachin\b|\brohingya\b|\barakan\b|\brakhine\b", 96.1, 20.5, "Myanmar"),
    (r"\bnaxal\w*\b|\bassam\b|\bnagaland\b|\bmanipur\b|\bpunjab\b|\btripura\b|\bhydrabad\b|\bhyderabad\b", 82.0, 21.5, "India"),
    (r"\bbaloch\w*\b|\bbaluch\w*\b|\bwaziristan\b", 66.9, 29.0, "Pakistan"),
    (r"\bfalkland\w*\b|\bmalvinas\b", -59.5, -51.7, "Falkland Islands"),
    (r"\bchaco\b", -60.5, -22.0, "Gran Chaco"),
    (r"\bcordillera del condor\b", -78.4, -3.9, "Ecuador–Peru Border"),
    (r"\bchiapas\b|\bzapatista\b|\bcristero\b|\byucatan\b|\bcaste war\b", -92.6, 16.7, "Southern Mexico"),
    (r"\btexas\b|\btexan\b", -97.7, 30.3, "Texas"),
    (r"\bzulu\b|\bboer\b|\btransvaal\b|\bxhosa\b|\binkatha\b|\banc\b", 28.0, -26.2, "South Africa"),
    (r"\bmaji[- ]?maji\b|\btanganyika\b", 36.7, -7.8, "Tanzania"),
    (r"\bherero\b|\bnama\b|\bsouth west africa\b", 17.1, -22.5, "Namibia"),
    (r"\bashanti\b|\basante\b", -1.6, 6.7, "Ghana"),
    (r"\bshining path\b|\bsendero\b", -74.2, -13.1, "Peru"),
    (r"\bfarc\b|\beln\b|\bthousand days\b", -74.1, 4.6, "Colombia"),
    (r"\bcontras?\b|\bsandinista\b", -86.2, 12.1, "Nicaragua"),
    (r"\bbolivar\b|\bgran colombia\b", -70.0, 7.5, "Northern South America"),
    (r"\bmeiji\b|\bsatsuma\b|\bboshin\b", 136.0, 35.0, "Japan"),
    (r"\bboxer\b|\btaiping\b|\bnian\b|\bopium\b|\bwarlord\b|\bsino-\b", 114.3, 32.0, "China"),
    (r"\bhukbalahap\b", 121.0, 14.6, "Philippines"),
    (r"\btamil\b|\bltte\b|\bjaffna\b", 80.5, 8.3, "Sri Lanka"),
    (r"\bpathet lao\b", 102.6, 18.0, "Laos"),
    (r"\bkhmer\b|\bkampuchea\b", 104.9, 11.6, "Cambodia"),
    (r"\bmaoist\b|\bnepal\b", 85.3, 27.7, "Nepal"),
    (r"\bsplm\b|\bspla\b|\bsouth sudan\b", 31.6, 4.85, "South Sudan"),
    (r"\bfrelimo\b|\brenamo\b", 35.5, -18.7, "Mozambique"),
    (r"\bunita\b|\bmpla\b", 17.9, -11.2, "Angola"),
    (r"\bal-shabaab\b|\bsomali\w*\b|\bmogadishu\b", 45.3, 2.05, "Somalia"),
    (r"\bboko haram\b", 13.1, 11.8, "Northeastern Nigeria"),
    (r"\bhezbollah\b|\bleban\w*\b|\bbeirut\b", 35.5, 33.9, "Lebanon"),
    (r"\bhouthi\b|\byemen\w*\b|\baden\b|\bsanaa\b", 44.2, 15.35, "Yemen"),
    (r"\bwahhabi\b|\bnejd\b|\bhejaz\b|\bsaudi\b", 45.0, 24.5, "Arabian Peninsula"),
    (r"\bisis\b|\bisil\b|\bmosul\b|\bfallujah\b", 43.1, 35.5, "Iraq / Syria"),
    (r"\btaliban\b|\bkabul\b|\bpanjshir\b", 69.2, 34.5, "Afghanistan"),
    (r"\bsikh\b|\bmaratha\b|\bmysore\b|\bsepoy\b|\bmughal\b", 77.2, 26.5, "India"),
    (r"\bburma\b|\bburmese\b|\bmyanmar\b", 96.1, 19.7, "Myanmar"),
    (r"\bchetnik\b|\bserb\w*\b|\bbelgrade\b", 20.5, 44.0, "Serbia"),
    (r"\bcarlist\b|\bspani\w*\b|\bspain\b|\bmadrid\b|\bcatalon\w*\b|\bbasque\b", -3.7, 40.4, "Spain"),
    (r"\bportug\w*\b|\blisbon\b", -8.2, 39.5, "Portugal"),
    (r"\bfranc\w*\b|\bfrench\b|\bparis\b|\bvendee\b|\bcommune\b", 2.3, 46.6, "France"),
    (r"\bprussi\w*\b|\bgerman\w*\b|\bbavari\w*\b|\bsaxony\b|\bschleswig\b", 10.4, 51.1, "Germany"),
    (r"\baustri\w*\b|\bhabsburg\b|\bvienna\b", 14.5, 47.5, "Austria"),
    (r"\bhungar\w*\b|\bbudapest\b", 19.5, 47.2, "Hungary"),
    (r"\bpoland\b|\bpolish\b|\bwarsaw\b", 19.1, 52.0, "Poland"),
    (r"\bital\w*\b|\brome\b|\bsardinia\b|\bsicily\b|\bnaples\b|\blombard\b|\bvenice\b|\bvenetian\b", 12.5, 42.5, "Italy"),
    (r"\bgreec\w*\b|\bgreek\b|\bathens\b|\bpeloponnes\w*\b|\bmacedon\w*\b", 22.9, 39.1, "Greece"),
    (r"\bbulgar\w*\b|\bsofia\b", 25.5, 42.7, "Bulgaria"),
    (r"\broman\w*ia\b|\bwallachia\b|\bmoldavia\b|\btransylvania\b", 25.0, 45.9, "Romania"),
    (r"\balbania\w*\b|\btirana\b", 20.1, 41.1, "Albania"),
    (r"\bsloven\w*\b", 14.8, 46.1, "Slovenia"),
    (r"\bczec\w*\b|\bbohemi\w*\b|\bprague\b|\bslovak\w*\b", 15.5, 49.8, "Central Europe"),
    (r"\bnetherland\w*\b|\bdutch\b|\bholland\b|\bflanders\b|\bbelgi\w*\b", 5.3, 51.5, "Low Countries"),
    (r"\bswitzer\w*\b|\bswiss\b|\bsonderbund\b", 8.2, 46.8, "Switzerland"),
    (r"\bdenmark\b|\bdanish\b|\bjutland\b", 9.5, 56.0, "Denmark"),
    (r"\bsweden\b|\bswedish\b", 15.5, 60.1, "Sweden"),
    (r"\bnorway\b|\bnorwegian\b", 10.7, 60.5, "Norway"),
    (r"\bfinland\b|\bfinnish\b|\bkarelia\b|\bwinter war\b", 25.7, 61.9, "Finland"),
    (r"\bireland\b|\birish\b|\bulster\b|\bira\b", -7.7, 53.3, "Ireland"),
    (r"\bengland\b|\benglish\b|\bbritain\b|\bbritish\b|\bscotland\b|\bscottish\b|\bwales\b", -2.0, 53.5, "Great Britain"),
    (r"\bukrain\w*\b|\bkiev\b|\bkyiv\b", 31.2, 49.0, "Ukraine"),
    (r"\bbelarus\w*\b|\bminsk\b", 27.9, 53.7, "Belarus"),
    (r"\bestonia\w*\b|\blatvia\w*\b|\blithuania\w*\b|\bforest brethren\b|\bbaltic\b", 24.6, 56.9, "Baltic States"),
    (r"\brussia\w*\b|\bsoviet\b|\bmoscow\b|\bmuscov\w*\b", 40.0, 56.0, "Russia"),
    (r"\bturkey\b|\bturkish\b|\bottman\b|\bottoman\b|\banatolia\b|\bconstantinople\b|\bistanbul\b", 34.0, 39.0, "Anatolia / Turkey"),
    (r"\bgeorgia\w*\b|\btbilisi\b", 43.5, 42.0, "Georgia"),
    (r"\barmenia\w*\b|\byerevan\b", 45.0, 40.1, "Armenia"),
    (r"\bazerbaijan\w*\b|\bbaku\b", 47.6, 40.1, "Azerbaijan"),
    # Middle East & North Africa
    (r"\biran\w*\b|\bpersia\w*\b|\btehran\b", 53.7, 32.4, "Iran"),
    (r"\biraq\w*\b|\bbaghdad\b|\bmesopotam\w*\b", 43.7, 33.2, "Iraq"),
    (r"\bsyria\w*\b|\baleppo\b", 38.5, 35.0, "Syria"),
    (r"\bisrael\w*\b|\bjerusalem\b", 35.0, 31.5, "Israel / Palestine"),
    (r"\bjordan\w*\b|\bamman\b", 36.2, 31.2, "Jordan"),
    (r"\bkuwait\w*\b", 47.5, 29.3, "Kuwait"),
    (r"\boman\w*\b|\bdhofar\b", 56.0, 21.5, "Oman"),
    (r"\begypt\w*\b|\bcairo\b|\bmehdi\b|\balexandria\b", 30.8, 27.0, "Egypt"),
    (r"\blibya\w*\b|\btripoli\b|\bcyrenaica\b|\bsanussi\b", 17.2, 27.0, "Libya"),
    (r"\btunisia\w*\b|\btunis\b|\bcarthag\w*\b", 9.5, 34.0, "Tunisia"),
    (r"\balgeri\w*\b|\balgiers\b|\bkabyle\b", 3.0, 34.0, "Algeria"),
    (r"\bmorocc\w*\b|\brif\b|\bfez\b", -6.8, 32.0, "Morocco"),
    (r"\bsudan\w*\b|\bkhartoum\b|\bmahdist\b", 30.2, 15.6, "Sudan"),
    # Sub-Saharan Africa
    (r"\bethiopia\w*\b|\babyssinia\w*\b|\baddis\b", 40.5, 9.1, "Ethiopia"),
    (r"\beritrea\w*\b|\basmara\b", 39.0, 15.3, "Eritrea"),
    (r"\bdjibouti\b", 42.6, 11.8, "Djibouti"),
    (r"\bkenya\w*\b|\bmau mau\b|\bnairobi\b", 37.9, 0.0, "Kenya"),
    (r"\buganda\w*\b|\bkampala\b|\blra\b", 32.3, 1.4, "Uganda"),
    (r"\brwanda\w*\b|\bkigali\b", 29.9, -1.9, "Rwanda"),
    (r"\bburundi\w*\b|\bbujumbura\b", 29.9, -3.4, "Burundi"),
    (r"\btanzania\w*\b|\bzanzibar\b", 35.0, -6.4, "Tanzania"),
    (r"\bdr congo\b|\bcongo\b|\bzaire\b|\bkinshasa\b", 23.6, -2.9, "DR Congo"),
    (r"\bcentral african\b|\bbangui\b", 20.9, 6.6, "Central African Republic"),
    (r"\bchad\w*\b|\bn'djamena\b", 18.7, 15.4, "Chad"),
    (r"\bcameroon\w*\b", 12.3, 5.9, "Cameroon"),
    (r"\bnigeria\w*\b|\blagos\b|\babuja\b", 8.7, 9.1, "Nigeria"),
    (r"\bniger\b|\bniamey\b", 8.1, 17.6, "Niger"),
    (r"\bmali\w*\b|\btimbuktu\b|\bazawad\b|\btuareg\b", -3.9, 17.5, "Mali"),
    (r"\bburkina\b", -1.6, 12.2, "Burkina Faso"),
    (r"\bsenegal\w*\b|\bcasamance\b", -14.5, 14.5, "Senegal"),
    (r"\bmauritania\w*\b", -10.9, 20.3, "Mauritania"),
    (r"\bguinea-bissau\b|\bguinea\b", -10.8, 10.5, "Guinea"),
    (r"\bsierra leone\b|\bfreetown\b", -11.8, 8.5, "Sierra Leone"),
    (r"\bliberia\w*\b|\bmonrovia\b", -9.4, 6.4, "Liberia"),
    (r"\bivory coast\b|\bcote d'ivoire\b|\bcôte d'ivoire\b", -5.5, 7.5, "Côte d'Ivoire"),
    (r"\bghana\w*\b|\btogo\b|\bbenin\b|\bdahomey\b", -1.0, 7.9, "West Africa"),
    (r"\bangola\w*\b|\bluanda\b", 17.9, -11.2, "Angola"),
    (r"\bnamibia\w*\b", 17.1, -22.5, "Namibia"),
    (r"\bzimbabwe\w*\b|\brhodesia\w*\b|\bmatabele\b", 29.2, -19.0, "Zimbabwe"),
    (r"\bmozambique\w*\b", 35.5, -18.7, "Mozambique"),
    (r"\bmadagasca\w*\b|\bmalagasy\b", 46.9, -18.8, "Madagascar"),
    (r"\bsouth africa\w*\b|\bcape\b", 25.0, -29.0, "South Africa"),
    (r"\bcomoros\b|\blesotho\b|\bbotswana\b|\bzambia\b|\bmalawi\b", 28.0, -15.0, "Southern Africa"),
    # Asia & Oceania
    (r"\bafghan\w*\b", 67.7, 33.9, "Afghanistan"),
    (r"\bpakistan\w*\b|\bsindh\b|\blawrence\b", 69.3, 30.4, "Pakistan"),
    (r"\bbangladesh\w*\b|\beast pakistan\b|\bbengal\b|\bchittagong\b", 90.4, 23.7, "Bangladesh"),
    (r"\bindia\w*\b|\bdelhi\b|\bmumbai\b|\bcalcutta\b", 78.9, 22.0, "India"),
    (r"\bsri lanka\w*\b|\bceylon\b", 80.7, 7.9, "Sri Lanka"),
    (r"\bchina\b|\bchinese\b|\bqing\b|\bming\b|\btang\b|\bsong\b|\bhan\b|\bbeijing\b|\bnanjing\b", 112.0, 34.0, "China"),
    (r"\bmongol\w*\b|\bulaanbaatar\b", 103.8, 46.9, "Mongolia"),
    (r"\bkorea\w*\b|\bseoul\b|\bpyongyang\b|\bjoseon\b", 127.5, 37.5, "Korea"),
    (r"\bjapan\w*\b|\btokyo\b|\bkyoto\b|\bokinawa\b", 138.2, 36.2, "Japan"),
    (r"\bvietnam\w*\b|\btonkin\b|\bannam\b|\bcochinchina\b|\bindochina\b|\bsaigon\b|\bhanoi\b", 106.7, 16.0, "Vietnam"),
    (r"\blaos\b|\blao\b|\bvientiane\b", 102.5, 19.8, "Laos"),
    (r"\bcambodia\w*\b|\bphnom penh\b", 104.9, 12.6, "Cambodia"),
    (r"\bthailand\b|\bthai\b|\bsiam\w*\b|\bbangkok\b|\bpatani\b", 100.9, 15.8, "Thailand"),
    (r"\bmalaysia\w*\b|\bmalaya\w*\b|\bsarawak\b|\bsabah\b|\bborneo\b", 102.0, 4.2, "Malaysia"),
    (r"\bindonesia\w*\b|\bdutch east indies\b|\bsulawesi\b|\bmoluccas\b|\bambon\b", 113.9, -2.5, "Indonesia"),
    (r"\bphilippin\w*\b|\bmanila\b|\bluzon\b", 121.8, 12.9, "Philippines"),
    (r"\btajikistan\b|\buzbekistan\b|\bkyrgyzstan\b|\bkazakhstan\b|\bturkmenistan\b|\bbukhara\b|\bkhiva\b|\bturkestan\b", 67.0, 41.0, "Central Asia"),
    (r"\baustralia\w*\b|\bnew zealand\b|\bmaori\b|\bbougainville\b|\bfiji\b|\bpapua new guinea\b", 147.0, -18.0, "Oceania"),
    # Americas
    (r"\bunited states\b|\bu\.s\.\b|\bamerican\b|\bvirginia\b|\bcalifornia\b|\bindian\b|\bsioux\b|\bapache\b|\bseminole\b|\bcomanche\b", -96.0, 38.0, "United States"),
    (r"\bcanada\b|\bcanadian\b|\bquebec\b|\bontario\b|\briel\b|\bnorth-west rebellion\b", -79.0, 46.5, "Canada"),
    (r"\bmexic\w*\b|\bveracruz\b|\bpuebla\b", -100.0, 21.5, "Mexico"),
    (r"\bguatemala\w*\b", -90.5, 15.5, "Guatemala"),
    (r"\bel salvador\b|\bsalvador\w*\b", -88.9, 13.8, "El Salvador"),
    (r"\bhonduras\b|\bhonduran\b", -86.2, 14.8, "Honduras"),
    (r"\bnicaragua\w*\b", -85.2, 12.8, "Nicaragua"),
    (r"\bcosta rica\w*\b", -84.0, 9.9, "Costa Rica"),
    (r"\bpanama\w*\b", -80.1, 8.9, "Panama"),
    (r"\bcuba\w*\b|\bhavana\b", -79.5, 21.8, "Cuba"),
    (r"\bhaiti\w*\b|\bsaint-domingue\b", -72.3, 18.9, "Haiti"),
    (r"\bdominican\b|\bsanto domingo\b", -70.2, 18.7, "Dominican Republic"),
    (r"\bgrenada\b|\bjamaica\b|\btrinidad\b|\bcaribbean\b", -72.0, 17.5, "Caribbean"),
    (r"\bcolombia\w*\b|\bbogota\b", -74.1, 4.6, "Colombia"),
    (r"\bvenezuela\w*\b|\bcaracas\b", -66.6, 8.0, "Venezuela"),
    (r"\becuador\w*\b|\bquito\b", -78.5, -1.8, "Ecuador"),
    (r"\bperu\w*\b|\blima\b|\binca\b", -75.0, -9.2, "Peru"),
    (r"\bbolivia\w*\b|\bla paz\b", -64.7, -16.3, "Bolivia"),
    (r"\bchile\w*\b|\bsantiago\b|\barauco\b|\bmapuche\b", -71.5, -33.5, "Chile"),
    (r"\bargentin\w*\b|\bbuenos aires\b|\bpatagonia\b|\briver plate\b|\bplatine\b", -63.6, -34.6, "Argentina"),
    (r"\bparaguay\w*\b|\basuncion\b", -58.4, -23.4, "Paraguay"),
    (r"\buruguay\w*\b|\bmontevideo\b", -55.8, -32.5, "Uruguay"),
    (r"\bbrazil\w*\b|\brio de janeiro\b|\bbahia\b|\bcanudos\b|\bfarrapos\b", -48.0, -14.2, "Brazil"),
]

COMPILED_GAZETTEER = [(re.compile(p, re.I), lon, lat, label) for p, lon, lat, label in PLACE_GAZETTEER]


def _deterministic_jitter(slug: str, lon: float, lat: float, radius_deg: float = 0.28) -> tuple[float, float]:
    """Apply a tiny deterministic spiral offset so multiple wars in the same country remain individually clickable."""
    h = int(hashlib.md5(slug.encode("utf-8")).hexdigest()[:8], 16)
    angle = (h % 3600) * (math.pi / 1800.0)
    r = radius_deg * (0.25 + 0.75 * ((h >> 12) % 1000) / 1000.0)
    nlon = max(-179.5, min(179.5, lon + r * math.cos(angle)))
    nlat = max(-80.0, min(80.0, lat + r * math.sin(angle)))
    return round(nlon, 4), round(nlat, 4)


def _match_gazetteer(location_name: str, name: str, belligerents: list[str]) -> tuple[float, float, str] | None:
    # Priority 1: explicit location_name (e.g. UCDP "Ethiopia", "Colombia", "Sri Lanka")
    for text in (location_name, name, " ".join(belligerents[:3])):
        if not text:
            continue
        for pat, lon, lat, label in COMPILED_GAZETTEER:
            if pat.search(text):
                return lon, lat, label
    return None


def audit_and_fix_locations(db_url: str) -> None:
    """Systemically verify and repair misplaced map coordinates across all 14,288 conflicts:
    1. Fix extreme polar coordinates (|lat| > 80) that break Mercator projection.
    2. Re-geocode COW/UCDP/Wikidata records stuck on coarse continental/ocean centroids.
    3. Snap misplaced parent wars (>1,200 km from child battles) to spatial median of their battles.
    4. Recompute macro-region classifications to stay consistent with corrected geometries.
    """
    console.rule("[bold cyan]WarAtlas Full Geospatial Coordinate Audit & Repair")

    with psycopg.connect(db_url, autocommit=False) as conn:
        with conn.cursor() as cur:
            # 1. Fix extreme polar points (e.g. Arctic Naval Operations at 90.0°N)
            cur.execute("""
                UPDATE conflicts
                SET geom_point = ST_SetSRID(ST_MakePoint(25.0, 72.5), 4326),
                    location_name = COALESCE(NULLIF(location_name, ''), 'Barents & Norwegian Seas'),
                    region = 'Europe'
                WHERE geom_point IS NOT NULL AND ABS(ST_Y(geom_point)) > 80
                RETURNING slug
            """)
            polar_fixed = cur.fetchall()
            if polar_fixed:
                console.log(f"[green]Fixed {len(polar_fixed)} extreme polar coordinate(s):[/] {[r[0] for r in polar_fixed]}")

            # 2. Re-geocode conflicts stacked on coarse continental / ocean centroids
            cur.execute("""
                SELECT
                    c.id::text, c.slug, c.name, COALESCE(c.location_name, ''),
                    ROUND(ST_X(c.geom_point))::int AS rlon,
                    ROUND(ST_Y(c.geom_point))::int AS rlat,
                    c.source_codes,
                    COALESCE(
                        (SELECT array_agg(p.name) FROM conflict_belligerents cb JOIN polities p ON p.id = cb.polity_id WHERE cb.conflict_id = c.id),
                        '{}'::text[]
                    ) AS bells
                FROM conflicts c
                WHERE c.geom_point IS NOT NULL
            """)
            all_rows = cur.fetchall()

            regeocoded_coarse = 0
            for cid, slug, name, loc_name, rlon, rlat, src_codes, bells in all_rows:
                is_coarse = (rlon, rlat) in COARSE_CENTROIDS
                # Only touch records on known coarse placeholder centroids (and skip curated landmark wars)
                if not is_coarse or "curated" in (src_codes or []):
                    continue
                match = _match_gazetteer(loc_name, name, list(bells or []))
                if not match:
                    continue
                lon, lat, label = match
                jlon, jlat = _deterministic_jitter(slug, lon, lat, radius_deg=0.30)
                new_reg = classify_region(jlon, jlat)
                cur.execute(
                    """
                    UPDATE conflicts
                    SET geom_point = ST_SetSRID(ST_MakePoint(%s, %s), 4326),
                        location_name = CASE WHEN COALESCE(location_name, '') = '' THEN %s ELSE location_name END,
                        region = %s
                    WHERE id = %s::uuid
                    """,
                    (jlon, jlat, label, new_reg, cid),
                )
                regeocoded_coarse += 1

            console.log(
                f"[bold green]Re-geocoded {regeocoded_coarse:,} conflicts[/] from coarse continental/ocean centroids to country/theater coordinates"
            )

            # 3. Snap misplaced parent wars/campaigns/theaters to the outlier-resistant spatial median of their child battles
            cur.execute("""
                WITH RECURSIVE tree AS (
                    SELECT c.id AS root_id, ch.id AS desc_id, 1 AS depth, ARRAY[c.id, ch.id] AS path
                    FROM conflicts c
                    JOIN conflicts ch ON ch.parent_conflict_id = c.id
                    WHERE c.geographic_scope <> 'global'
                      AND NOT ('curated' = ANY(c.source_codes))
                    UNION ALL
                    SELECT t.root_id, ch.id, t.depth + 1, t.path || ch.id
                    FROM tree t
                    JOIN conflicts ch ON ch.parent_conflict_id = t.desc_id
                    WHERE t.depth < 4 AND NOT (ch.id = ANY(t.path))
                ),
                medians AS (
                    SELECT
                        t.root_id,
                        COUNT(DISTINCT t.desc_id) AS kid_cnt,
                        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ST_X(d.geom_point)) AS med_lon,
                        PERCENTILE_CONT(0.5) WITHIN GROUP (ORDER BY ST_Y(d.geom_point)) AS med_lat
                    FROM tree t
                    JOIN conflicts d ON d.id = t.desc_id
                    WHERE d.geom_point IS NOT NULL
                    GROUP BY t.root_id
                    HAVING COUNT(DISTINCT t.desc_id) >= 2
                )
                SELECT
                    c.id::text, c.slug, c.name,
                    ST_X(c.geom_point) AS cur_lon, ST_Y(c.geom_point) AS cur_lat,
                    m.med_lon, m.med_lat, m.kid_cnt,
                    ST_Distance(
                        c.geom_point::geography,
                        ST_SetSRID(ST_MakePoint(m.med_lon, m.med_lat), 4326)::geography
                    ) / 1000.0 AS dist_km
                FROM medians m
                JOIN conflicts c ON c.id = m.root_id
                WHERE c.geom_point IS NOT NULL
                  AND (
                      ST_Distance(
                          c.geom_point::geography,
                          ST_SetSRID(ST_MakePoint(m.med_lon, m.med_lat), 4326)::geography
                      ) / 1000.0 > 1100.0
                  )
                ORDER BY dist_km DESC
            """)
            misplaced_parents = cur.fetchall()
            for cid, slug, name, cur_lon, cur_lat, med_lon, med_lat, kid_cnt, dist_km in misplaced_parents:
                new_reg = classify_region(med_lon, med_lat)
                cur.execute(
                    """
                    UPDATE conflicts
                    SET geom_point = ST_SetSRID(ST_MakePoint(%s, %s), 4326),
                        region = %s
                    WHERE id = %s::uuid
                    """,
                    (round(float(med_lon), 4), round(float(med_lat), 4), new_reg, cid),
                )
            console.log(
                f"[bold green]Snapped {len(misplaced_parents):,} misplaced parent wars/campaigns[/] (>1,100 km off) to the spatial median of their child battles"
            )
            if misplaced_parents:
                top_preview = ", ".join(f"{r[2]} ({int(r[8]):,}km)" for r in misplaced_parents[:8])
                console.log(f"[dim]Largest corrections: {top_preview}[/]")

        conn.commit()
    console.log("[bold green]Geospatial coordinate repair committed to PostGIS![/]")
