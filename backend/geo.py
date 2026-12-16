"""Pan-India State, UT, and City coordinate lookup with deterministic micro-jitter."""

from __future__ import annotations

import hashlib
import re

STATE_COORDS: dict[str, tuple[float, float]] = {
    "andhra pradesh": (15.9129, 79.7400),
    "arunachal pradesh": (28.2180, 94.7278),
    "assam": (26.2006, 92.9376),
    "bihar": (25.0961, 85.3131),
    "chhattisgarh": (21.2787, 81.8661),
    "goa": (15.2993, 74.1240),
    "gujarat": (22.2587, 71.1924),
    "haryana": (29.0588, 76.0856),
    "himachal pradesh": (31.1048, 77.1734),
    "jharkhand": (23.6102, 85.2799),
    "karnataka": (15.3173, 75.7139),
    "kerala": (10.8505, 76.2711),
    "madhya pradesh": (22.9734, 78.6569),
    "maharashtra": (19.7515, 75.7139),
    "manipur": (24.6637, 93.9063),
    "meghalaya": (25.4670, 91.3662),
    "mizoram": (23.1645, 92.9376),
    "nagaland": (26.1584, 94.5624),
    "odisha": (20.9517, 85.0985),
    "punjab": (31.1471, 75.3412),
    "rajasthan": (27.0238, 74.2179),
    "sikkim": (27.5330, 88.5122),
    "tamil nadu": (11.1271, 78.6569),
    "telangana": (18.1124, 79.0193),
    "tripura": (23.9408, 91.9882),
    "uttar pradesh": (26.8467, 80.9462),
    "uttarakhand": (30.0668, 79.0193),
    "west bengal": (22.9868, 87.8550),
    "andaman and nicobar islands": (11.7401, 92.6586),
    "chandigarh": (30.7333, 76.7794),
    "dadra and nagar haveli and daman and diu": (20.3974, 72.8328),
    "delhi": (28.7041, 77.1025),
    "jammu and kashmir": (33.7782, 76.5762),
    "ladakh": (34.1526, 77.5771),
    "lakshadweep": (10.5667, 72.6417),
    "puducherry": (11.9416, 79.8083),
}

CITY_COORDS: dict[str, tuple[float, float]] = {
    "howrah": (22.5958, 88.2636),
    "kolkata": (22.5726, 88.3639),
    "siliguri": (26.7271, 88.3953),
    "durgapur": (23.5204, 87.3119),
    "asansol": (23.6739, 86.9524),
    "patna": (25.5941, 85.1376),
    "gaya": (24.7914, 85.0002),
    "muzaffarpur": (26.1209, 85.3647),
    "mumbai": (19.0760, 72.8777),
    "pune": (18.5204, 73.8567),
    "nagpur": (21.1458, 79.0882),
    "thane": (19.2183, 72.9781),
    "nashik": (19.9975, 73.7898),
    "bengaluru": (12.9716, 77.5946),
    "bangalore": (12.9716, 77.5946),
    "mysuru": (12.2958, 76.6394),
    "mangaluru": (12.9141, 74.8560),
    "hubballi": (15.3647, 75.1240),
    "chennai": (13.0827, 80.2707),
    "coimbatore": (11.0168, 76.9558),
    "madurai": (9.9252, 78.1198),
    "tiruchirappalli": (10.7905, 78.7047),
    "hyderabad": (17.3850, 78.4867),
    "warangal": (17.9689, 79.5941),
    "jaipur": (26.9124, 75.7873),
    "jodhpur": (26.2389, 73.0243),
    "udaipur": (24.5854, 73.7125),
    "kota": (25.2138, 75.8648),
    "ahmedabad": (23.0225, 72.5714),
    "surat": (21.1702, 72.8311),
    "vadodara": (22.3072, 73.1812),
    "rajkot": (22.3039, 70.8022),
    "kochi": (9.9312, 76.2673),
    "thiruvananthapuram": (8.5241, 76.9366),
    "kozhikode": (11.2588, 75.7804),
    "guwahati": (26.1445, 91.7362),
    "dibrugarh": (27.4728, 94.9120),
    "lucknow": (26.8467, 80.9462),
    "kanpur": (26.4499, 80.3319),
    "varanasi": (25.3176, 82.9739),
    "agra": (27.1767, 78.0081),
    "prayagraj": (25.4358, 81.8463),
    "noida": (28.5355, 77.3910),
    "srinagar": (34.0837, 74.7973),
    "jammu": (32.7266, 74.8570),
    "bhopal": (23.2599, 77.4126),
    "indore": (22.7196, 75.8577),
    "gwalior": (26.2183, 78.1828),
    "jabalpur": (23.1815, 79.9864),
    "bhubaneswar": (20.2961, 85.8245),
    "cuttack": (20.4625, 85.8830),
    "rourkela": (22.2604, 84.8536),
    "chandigarh": (30.7333, 76.7794),
    "delhi": (28.6139, 77.2090),
    "new delhi": (28.6139, 77.2090),
    "gurugram": (28.4595, 77.0266),
    "faridabad": (28.4089, 77.3178),
    "amritsar": (31.6340, 74.8723),
    "ludhiana": (30.9010, 75.8573),
    "jalandhar": (31.3260, 75.5762),
    "ranchi": (23.3441, 85.3096),
    "jamshedpur": (22.8046, 86.2029),
    "raipur": (21.2514, 81.6296),
    "dehradun": (30.3165, 78.0322),
    "shimla": (31.1048, 77.1734),
    "visakhapatnam": (17.6868, 83.2185),
    "vijayawada": (16.5062, 80.6480),
    "shillong": (25.5788, 91.8933),
    "imphal": (24.8170, 93.9368),
    "agartala": (23.8315, 91.2868),
    "panaji": (15.4909, 73.8278),
    "puducherry": (11.9416, 79.8083),
    "gangtok": (27.3314, 88.6138),
    "leh": (34.1526, 77.5771),
}

# PIN code prefix (first 2 digits) -> approximate state center fallback
PIN_PREFIX_COORDS: dict[str, tuple[float, float]] = {
    "11": (28.6139, 77.2090),  # Delhi
    "12": (29.0588, 76.0856),  # Haryana
    "13": (30.7333, 76.7794),  # Haryana / Chandigarh
    "14": (31.1471, 75.3412),  # Punjab
    "15": (30.9010, 75.8573),  # Punjab
    "16": (30.7333, 76.7794),  # Chandigarh
    "17": (31.1048, 77.1734),  # Himachal Pradesh
    "18": (32.7266, 74.8570),  # Jammu
    "19": (34.0837, 74.7973),  # Kashmir / Ladakh
    "20": (27.1767, 78.0081),  # UP
    "22": (26.8467, 80.9462),  # UP
    "30": (26.9124, 75.7873),  # Rajasthan
    "38": (23.0225, 72.5714),  # Gujarat
    "40": (19.0760, 72.8777),  # Maharashtra
    "41": (18.5204, 73.8567),  # Pune / Maharashtra
    "44": (21.1458, 79.0882),  # Nagpur / Maharashtra
    "45": (22.7196, 75.8577),  # Indore / MP
    "46": (23.2599, 77.4126),  # Bhopal / MP
    "49": (21.2514, 81.6296),  # Chhattisgarh
    "50": (17.3850, 78.4867),  # Telangana
    "53": (17.6868, 83.2185),  # Andhra Pradesh
    "56": (12.9716, 77.5946),  # Bengaluru / Karnataka
    "60": (13.0827, 80.2707),  # Chennai / TN
    "68": (9.9312, 76.2673),   # Kochi / Kerala
    "70": (22.5726, 88.3639),  # Kolkata / WB
    "71": (22.5958, 88.2636),  # Howrah / WB
    "75": (20.2961, 85.8245),  # Odisha
    "78": (26.1445, 91.7362),  # Assam
    "80": (25.5941, 85.1376),  # Patna / Bihar
    "83": (23.3441, 85.3096),  # Jharkhand
}

INDIA_CENTER = (22.5, 79.0)


def _deterministic_jitter(key: str, scale: float = 0.03) -> tuple[float, float]:
    digest = hashlib.md5(key.encode("utf-8")).digest()
    dx = ((int.from_bytes(digest[:4], "big") / 0xFFFFFFFF) - 0.5) * 2.0 * scale
    dy = ((int.from_bytes(digest[4:8], "big") / 0xFFFFFFFF) - 0.5) * 2.0 * scale
    return dx, dy


def resolve_coordinates(
    city_or_pin: str = "",
    state: str = "",
    complaint_text: str = "",
    seed_key: str = "",
) -> tuple[float, float]:
    """Resolve (lat, lng) from city, PIN, state, or complaint text with micro-jitter."""
    haystack = f"{city_or_pin} {complaint_text}".lower()
    base: tuple[float, float] | None = None

    for city, coords in CITY_COORDS.items():
        if re.search(rf"\b{re.escape(city)}\b", haystack):
            base = coords
            break

    if base is None:
        pin_match = re.search(r"\b([1-8]\d{5})\b", haystack)
        if pin_match:
            prefix = pin_match.group(1)[:2]
            base = PIN_PREFIX_COORDS.get(prefix)

    if base is None and state.strip():
        base = STATE_COORDS.get(state.strip().lower())

    if base is None:
        base = INDIA_CENTER

    dlat, dlng = _deterministic_jitter(seed_key or f"{city_or_pin}:{state}", scale=0.028)
    return round(base[0] + dlat, 5), round(base[1] + dlng, 5)
