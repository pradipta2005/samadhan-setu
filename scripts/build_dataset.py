import json
import os
import re
import pandas as pd

os.makedirs("data", exist_ok=True)

# ==============================================================================
# 1. LOAD & CLEAN RAW KAGGLE DATA (STRICT UTF-8)
# ==============================================================================
train_df = pd.read_csv("raw_data/grievances_synthetic.csv", encoding="utf-8")
holdout_df = pd.read_csv("raw_data/grievances_holdout_templates.csv", encoding="utf-8")

# Drop null rows or repeated header strings ("category")
train_df = train_df[train_df["category"].notna() & (train_df["category"] != "category")].copy()
holdout_df = holdout_df[holdout_df["category"].notna() & (holdout_df["category"] != "category")].copy()

def clean_for_embedding(text: str) -> str:
    text = str(text).strip()
    text = re.sub(
        r"^(Dear officer|Namaste sir|Sir/Madam|Respected sir|Hello sir|महोदय)[,\s]*",
        "",
        text,
        flags=re.IGNORECASE,
    )
    return re.sub(r"\s+", " ", text).strip()

def detect_lang(text: str) -> str:
    if re.search(r"[\u0980-\u09FF]", text):
        return "bn"
    if re.search(r"[\u0900-\u097F]", text):
        return "hi_mixed" if re.search(r"[a-zA-Z]{3,}", text) else "hi"
    return "en_hinglish"

def extract_or_assign_ward(text: str, idx: int) -> str:
    match = re.search(r"(Ward\s*\d+|Sector\s*\d+|Area\s*\d+)", str(text), flags=re.IGNORECASE)
    if match:
        return match.group(1).title()
    wards = ["Ward 04 - Central", "Ward 07 - North", "Ward 12 - Market", "Ward 15 - Station", "Ward 21 - South"]
    return wards[idx % len(wards)]

train_df["clean_text"] = train_df["text"].apply(clean_for_embedding)
train_df = train_df[train_df["clean_text"].str.len() >= 15].drop_duplicates(subset=["clean_text"])

# Balanced sample: up to 150 rows per department (~2,100 base rows)
balanced_df = (
    train_df.sample(frac=1, random_state=42)
    .groupby("category", as_index=False)
    .head(150)
    .reset_index(drop=True)
)

master = pd.DataFrame({
    "complaint_id": balanced_df["grievance_id"],
    "complaint_text": balanced_df["text"],
    "embed_text": balanced_df["clean_text"],
    "language": balanced_df["text"].apply(detect_lang),
    "department": balanced_df["category"],
    "ward": [extract_or_assign_ward(t, i) for i, t in enumerate(balanced_df["text"])],
    "date": pd.date_range(end="2026-12-15", periods=len(balanced_df)).strftime("%Y-%m-%d"),
    "status": "Pending",
})

# ==============================================================================
# 2. INJECT ALL 22 INDIAN LANGUAGES + CODE-MIXED TWIN CLUSTERS
# ==============================================================================
pan_india_twins = [
    # --- Ward 12 Broken Road Divider & Potholes (All 22 Indian Languages!) ---
    ("GRV_22L_001", "Ward 12 बाजार के पास रोड डिवाइडर टूटा है और बड़ा गड्ढा है, रोज एक्सीडेंट हो रहा है।", "hi", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_002", "Ward 12 বাজারের কাছে রাস্তার ডিভাইডার ভাঙা এবং বিশাল গর্ত, প্রতিদিন দুর্ঘটনা ঘটছে।", "bn", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_003", "வார்டு 12 சந்தை அருகே சாலை தடுப்பு உடைந்து பெரிய பள்ளம் உள்ளது, தினமும் விபத்து நடக்கிறது.", "ta", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_004", "వార్డ్ 12 మార్కెట్ దగ్గర రోడ్డు డివైడర్ విరిగి పెద్ద గుంత పడింది, రోజు ప్రమాదాలు జరుగుతున్నాయి.", "te", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_005", "प्रभाग १२ बाजाराजवळ रस्त्याचा दुभाजक तुटला असून मोठा खड्डा पडला आहे, रोज अपघात होत आहेत.", "mr", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_006", "વોર્ડ 12 બજાર પાસે રોડ ડિવાઈડર તૂટી ગયું છે અને મોટો ખાડો પડ્યો છે, રોજ અકસ્માત થાય છે.", "gu", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_007", "ವಾರ್ಡ್ 12 ಮಾರುಕಟ್ಟೆ ಬಳಿ ರಸ್ತೆ ವಿಭಜಕ ಮುರಿದು ದೊಡ್ಡ ಗುಂಡಿ ಬಿದ್ದಿದೆ, ಪ್ರತಿದಿನ ಅಪಘಾತವಾಗುತ್ತಿದೆ.", "kn", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_008", "വാർഡ് 12 മാർക്കറ്റിന് സമീപം റോഡ് ഡിവൈഡർ തകർന്ന് വലിയ കുഴി രൂപപ്പെട്ടിരിക്കുന്നു, അപകടങ്ങൾ പതിവാണ്.", "ml", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_009", "ਵਾਰਡ 12 ਬਾਜ਼ਾਰ ਨੇੜੇ ਸੜਕ ਦਾ ਡਿਵਾਈਡਰ ਟੁੱਟਿਆ ਹੋਇਆ ਹੈ ਅਤੇ ਵੱਡਾ ਟੋਆ ਪਿਆ ਹੈ, ਰੋਜ਼ ਹਾਦਸੇ ਹੋ ਰਹੇ ਹਨ।", "pa", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_010", "ୱାର୍ଡ ୧୨ ବଜାର ନିକଟରେ ରାସ୍ତା ଡିଭାଇଡର ଭାଙ୍ଗି ବଡ଼ ଗାତ ହୋଇଛି, ପ୍ରତିଦିନ ଦୁର୍ଘଟଣା ଘଟୁଛି।", "or", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_011", "ৱাৰ্ড ১২ বজাৰৰ ওচৰত ৰাস্তাৰ ডিভাইডাৰ ভাঙি ডাঙৰ গাঁত হৈছে, প্ৰতিদিনে দুৰ্ঘটনা ঘটিছে।", "as", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_012", "وارڈ 12 بازار کے قریب سڑک کا ڈیوائیڈر ٹوٹا ہوا ہے اور بڑا گڑھا ہے، روز حادثات ہو رہے ہیں۔", "ur", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_013", "वार्ड 12 बाजार के नजदीक सड़क के डिवाइडर टूटल छै आ बड़का गड्ढा भ गेल छै, रोज दुर्घटना भ रहल छै।", "mai", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_014", "वार्ड 12 बाजार नजीक सड़क दा डिवाइडर टुट्टी गेआ ऐ ते बड्डा खड्डा ऐ, रोज हादसे होआ करदे न।", "doi", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_015", "वार्ड १२ बाजाराकडेन रस्त्याचो दुभाजक मोडला आनी व्हडलो फोंड पडला, दर दिसा अपघात जातात.", "kok", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_016", "वार्ड १२ बजार नजिकै सडकको डिभाइडर भाँचिएको छ र ठूलो खाल्डो छ, दिनहुँ दुर्घटना भइरहेको छ।", "ne", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_017", "द्वादश-प्रभागे आपणस्य समीपे मार्गविभाजकः भग्नः अस्ति तथा च महान् गर्तः अस्ति, प्रतिदिनं दुर्घटनाः भवन्ति।", "sa", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_018", "वार्ड 12 बाजारनि खाथियाव लामानि डिभाइडारआ बायदों आरो गिदिर गब्लं दं, सानफ्रोमबो जाब्रबथाय जादों।", "brx", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_019", "वारड 12 बाजार रेयाः सुर रे सड़क रेयाः डिवाइडर रापुद आकाना आर मारां गाड़ा मेनाःआ, दिनम गे दुर्घटना हुयुः काना।", "sat", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_020", "وارڈ 12 بازارس نزدیق چھُ سڑکہِ ہُند ڈوائیڈر پھُٹمُت تہٕ بٔڈ کھٔڈ، روز چھِ حادثہٕ گژھان۔", "ks", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_021", "وارڊ 12 بازار ويجهو روڊ جو ڊوائيڊر ٽٽل آهي ۽ وڏو کڏو آهي، روزانو حادثا ٿي رهيا آهن.", "sd", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_022", "ৱাৰ্ড ১২ বজাৰ মনাক্তা লম্বীগী দিভাইদর থুগাইরে অমসুং অচৌবা কোম লৈরে, নুমিৎ খুদিংগী এক্সিদেন্ত থোক্লি।", "mni", "Roads & Infrastructure", "Ward 12", "2026-12-15"),
    ("GRV_22L_023", "Ward 12 bazar er kache road divider 3 din dhore bhanga, bike accident hocche.", "banglish", "Roads & Infrastructure", "Ward 12", "2026-12-15"),

    # --- Ward 15 Live Hanging Wire Emergency Cluster ---
    ("GRV_22L_024", "Ward 15 स्टेशन रोड पर बिजली का हाई वोल्टेज तार नीचे लटक रहा है, करंट लगने का खतरा है।", "hi", "Electricity", "Ward 15 - Station", "2026-12-15"),
    ("GRV_22L_025", "Ward 15 স্টেশন রোডে হাই-ভোল্টেজ ইলেকট্রিক তার নিচে ঝুলে আছে, যেকোনো সময় বড় বিপদ হতে পারে।", "bn", "Electricity", "Ward 15 - Station", "2026-12-15"),
    ("GRV_22L_026", "வார்டு 15 ஸ்டேஷன் சாலையில் உயர் அழுத்த மின்சார கம்பி தாழ்வாக தொங்குகிறது, உயிருக்கு ஆபத்து.", "ta", "Electricity", "Ward 15 - Station", "2026-12-15"),
    ("GRV_22L_027", "వార్డ్ 15 స్టేషన్ రోడ్డులో హై వోల్టేజ్ విద్యుత్ తీగ కిందకు వేలాడుతోంది, షాక్ కొట్టే ప్రమాదం ఉంది.", "te", "Electricity", "Ward 15 - Station", "2026-12-15"),
    ("GRV_22L_028", "Ward 15 station road pe electric wire loose hoke latak raha hai, current lagne ka dar hai.", "hinglish", "Electricity", "Ward 15 - Station", "2026-12-15"),

    # --- Ward 07 Contaminated Drinking Water Cluster ---
    ("GRV_22L_029", "Ward 07 में पिछले एक हफ्ते से नल में गंदा और बदबूदार सीवर का पानी आ रहा है।", "hi", "Water Supply", "Ward 07 - North", "2026-12-15"),
    ("GRV_22L_030", "Ward 07 এলাকায় গত এক সপ্তাহ ধরে কলে নোংরা ও দুর্গন্ধযুক্ত পানীয় জল আসছে।", "bn", "Water Supply", "Ward 07 - North", "2026-12-15"),
    ("GRV_22L_031", "प्रभाग ०७ मध्ये गेल्या आठवड्यापासून नळाला गढूळ आणि दुर्गंधीयुक्त पिण्याचे पाणी येत आहे.", "mr", "Water Supply", "Ward 07 - North", "2026-12-15"),
    ("GRV_22L_032", "Ward 07 mein pichle 7 din se tap mein ganda sewage mixed pani aa raha hai.", "hinglish", "Water Supply", "Ward 07 - North", "2026-12-15"),
]

twin_df = pd.DataFrame(
    pan_india_twins,
    columns=["complaint_id", "complaint_text", "language", "department", "ward", "date"],
)
twin_df["embed_text"] = twin_df["complaint_text"].apply(clean_for_embedding)
twin_df["status"] = "Pending"

master = pd.concat([master, twin_df], ignore_index=True)
master.to_csv("data/master_complaints.csv", index=False, encoding="utf-8-sig")

# ==============================================================================
# 3. BUILD UNSEEN MULTILINGUAL EVALUATION BENCHMARK (eval_queries.csv)
# ==============================================================================
holdout_sample = (
    holdout_df.sample(frac=1, random_state=99)
    .groupby("category", as_index=False)
    .head(4)
    .reset_index(drop=True)
)

eval_df = pd.DataFrame({
    "query_id": holdout_sample["grievance_id"],
    "query_text": holdout_sample["text"],
    "clean_query": holdout_sample["text"].apply(clean_for_embedding),
    "language": holdout_sample["text"].apply(detect_lang),
    "expected_department": holdout_sample["category"],
})

extra_eval = pd.DataFrame([
    ("EVAL_ML_01", "রাস্তার ডিভাইডার ভেঙে পড়ে আছে ওয়ার্ড ১২-তে, খুব বিপদ হচ্ছে।", "bn", "Roads & Infrastructure"),
    ("EVAL_ML_02", "Ward 12 er rasta bhenge geche ar divider toota, accident hochhe.", "banglish", "Roads & Infrastructure"),
    ("EVAL_ML_03", "சாலையில் பெரிய பள்ளம் உள்ளது, வாகனங்கள் விபத்துக்குள்ளாகின்றன.", "ta", "Roads & Infrastructure"),
    ("EVAL_ML_04", "రోడ్డు మధ్యలో పెద్ద గుంత పడింది, రాత్రిపూట ప్రమాదాలు జరుగుతున్నాయి.", "te", "Roads & Infrastructure"),
    ("EVAL_ML_05", "રસ્તા પર વીજળીનો જીવંત તાર લટકી રહ્યો છે, શોક લાગવાનો ભય છે.", "gu", "Electricity"),
    ("EVAL_ML_06", "ರಸ್ತೆಯಲ್ಲಿ ವಿದ್ಯುತ್ ತಂತಿ ತುಂಡಾಗಿ ಬಿದ್ದಿದೆ, ಅಪಾಯವಿದೆ.", "kn", "Electricity"),
    ("EVAL_ML_07", "റോഡിൽ വൈദ്യുതി കമ്പി പൊട്ടി വീണുകിടക്കുന്നു, അപകടസാധ്യതയുണ്ട്.", "ml", "Electricity"),
    ("EVAL_ML_08", "ਪੀਣ ਵਾਲੇ ਪਾਣੀ ਵਿੱਚ ਗੰਦਾ ਨਾਲੇ ਦਾ ਪਾਣੀ ਮਿਲ ਕੇ ਆ ਰਿਹਾ ਹੈ।", "pa", "Water Supply"),
    ("EVAL_ML_09", "ପିଇବା ପାଣିରେ ଦୁର୍ଗନ୍ଧ ଓ ମଇଳା ଆସୁଛି, ଲୋକେ ରୋଗରେ ପଡୁଛନ୍ତି।", "or", "Water Supply"),
    ("EVAL_ML_10", "پینے کے پانی میں گندا پانی شامل ہو کر آ رہا ہے، فوری کارروائی کریں۔", "ur", "Water Supply"),
    ("EVAL_ML_11", "জন্ম সার্টিফিকেটে নামের বানান ভুল আছে, অফিসে কেউ কাজ করছে না।", "bn", "Municipal Certificates"),
    ("EVAL_ML_12", "সরকারি হাসপাতালে ডাক্তার ও জরুরি ওষুধ পাওয়া যাচ্ছে না।", "bn", "Healthcare & Hospitals"),
], columns=["query_id", "query_text", "language", "expected_department"])
extra_eval["clean_query"] = extra_eval["query_text"].apply(clean_for_embedding)

eval_df = pd.concat([eval_df, extra_eval], ignore_index=True)
eval_df.to_csv("data/eval_queries.csv", index=False, encoding="utf-8-sig")

# ==============================================================================
# 4. GENERATE 14 DEPARTMENTS -> 56 SUB-ISSUES & EMERGENCY HAZARD ANCHORS
# ==============================================================================
taxonomy_and_hazards = {
    "departments": {
        "Roads & Infrastructure": {
            "code": "DEPT-ROAD",
            "description": "Public roads, highways, potholes, dividers, footpaths, bridges, and storm drainage.",
            "sub_issues": [
                {"id": "ROAD-01", "title": "Deep Potholes & Damaged Road Surface", "sla": "48 Hours", "semantic_anchor": "Deep potholes, broken asphalt, craters on main road causing vehicle damage and accidents. सड़क पर बड़े गड्ढे, टूटी सड़क, রাস্তায় বিশাল গর্ত।"},
                {"id": "ROAD-02", "title": "Broken Road Divider & Missing Barricades", "sla": "24 Hours", "semantic_anchor": "Broken concrete road divider, missing median barrier, wrong-side driving collision risk. टूटा हुआ रोड डिवाइडर, রাস্তার ডিভাইডার ভাঙা।"},
                {"id": "ROAD-03", "title": "Open Manhole & Uncovered Drain Pit", "sla": "4 Hours (Critical)", "semantic_anchor": "Open uncovered manhole lid, exposed deep drainage pit on footpath or road fall hazard. खुला मैनहोल, খোলা ম্যানহোল।"},
                {"id": "ROAD-04", "title": "Severe Waterlogging & Blocked Storm Drain", "sla": "12 Hours", "semantic_anchor": "Heavy rainwater accumulation, flooded street, clogged storm water drain blocking traffic. जलभराव, রাস্তায় জল জমে যাওয়া।"}
            ]
        },
        "Water Supply": {
            "code": "DEPT-WATR",
            "description": "Municipal drinking water distribution, pipeline maintenance, and water quality.",
            "sub_issues": [
                {"id": "WATR-01", "title": "Contaminated or Foul-Smelling Drinking Water", "sla": "6 Hours (Health Hazard)", "semantic_anchor": "Dirty muddy sewage-mixed tap water, foul smell, yellow contaminated drinking water. गंदा और बदबूदार पानी, নোংরা ও দুর্গন্ধযুক্ত পানীয় জল।"},
                {"id": "WATR-02", "title": "Main Water Pipeline Burst & Heavy Leakage", "sla": "6 Hours", "semantic_anchor": "Burst municipal water supply pipe, continuous clean water wastage flooding street. पानी की पाइपलाइन फटना, জলের পাইপ ফেটে যাওয়া।"},
                {"id": "WATR-03", "title": "Complete No Water Supply & Low Pressure", "sla": "24 Hours", "semantic_anchor": "No drinking water supply in taps for days, dry pipeline, extreme low water pressure. पानी की सप्लाई बंद, নলে জল আসছে না।"},
                {"id": "WATR-04", "title": "Illegal Water Connection & Booster Theft", "sla": "72 Hours", "semantic_anchor": "Unauthorized water line tapping, illegal motor pump sucking main supply water. अवैध पानी कनेक्शन, অবৈধ জলের সংযোগ।"}
            ]
        },
        "Electricity": {
            "code": "DEPT-ELEC",
            "description": "Power distribution, overhead lines, transformers, street lighting, and metering.",
            "sub_issues": [
                {"id": "ELEC-01", "title": "Live Hanging or Exposed High-Voltage Wire", "sla": "2 Hours (Immediate Dispatch)", "semantic_anchor": "Live naked electric wire hanging low on street, snapped power cable electrocution shock hazard. बिजली का नंगा तार लटक रहा है, ইলেকট্রিক তার ঝুলছে।"},
                {"id": "ELEC-02", "title": "Transformer Sparking, Fire or Blast Risk", "sla": "2 Hours (Immediate Dispatch)", "semantic_anchor": "Electric transformer sparking, smoke, oil leak, short circuit fire hazard near houses. ट्रांसफार्मर में आग और स्पार्किंग, ট্রান্সফরমারে আগুন।"},
                {"id": "ELEC-03", "title": "Frequent Unscheduled Power Cuts & Low Voltage", "sla": "12 Hours", "semantic_anchor": "Frequent power outage, load shedding, phase failure, severe voltage fluctuation. बार-बार बिजली कटौती, লোডশেডিং ও ভোল্টেজ সমস্যা।"},
                {"id": "ELEC-04", "title": "Non-Functional Streetlights & Dark Roads", "sla": "48 Hours", "semantic_anchor": "Broken street light poles, pitch dark road at night creating safety and accident risk. स्ट्रीट लाइट खराब है, রাস্তার আলো জ্বলছে না।"}
            ]
        },
        "Sanitation & Garbage": {
            "code": "DEPT-SANI",
            "description": "Solid waste collection, sewer cleaning, public hygiene, and carcass disposal.",
            "sub_issues": [
                {"id": "SANI-01", "title": "Uncollected Garbage Overflow & Missed Pickup", "sla": "24 Hours", "semantic_anchor": "Overflowing garbage dump, municipal waste van not coming for days, foul stench. कचरा जमा है, আবর্জনা জমে আছে।"},
                {"id": "SANI-02", "title": "Choked Sewer Line & Sewage Overflow", "sla": "12 Hours", "semantic_anchor": "Blocked underground drainage, overflowing gutter and raw sewage on streets. सीवर जाम और गंदा पानी ओवरफ्लो, নর্দমা উপচে পড়ছে।"},
                {"id": "SANI-03", "title": "Dead Animal Carcass & Bio-Medical Waste", "sla": "6 Hours", "semantic_anchor": "Dead stray animal lying on road, rotting carcass, unhygienic medical waste infection risk. मरा हुआ जानवर पड़ा है, রাস্তায় মৃত পশু।"},
                {"id": "SANI-04", "title": "Blocked & Unhygienic Public Toilet", "sla": "24 Hours", "semantic_anchor": "Dirty community washroom, choked public toilet, no water or cleaning staff. सार्वजनिक शौचालय गंदा है, পাবলিক টয়লেট অপরিষ্কার।"}
            ]
        },
        "Healthcare & Hospitals": {
            "code": "DEPT-HLTH",
            "description": "Government hospitals, primary health centers, ambulances, and disease control.",
            "sub_issues": [
                {"id": "HLTH-01", "title": "Absence of Doctors & Emergency Negligence", "sla": "2 Hours (Critical)", "semantic_anchor": "No duty doctor available in government hospital emergency ward, patient denied treatment. सरकारी अस्पताल में डॉक्टर नहीं हैं, হাসপাতালে ডাক্তার নেই।"},
                {"id": "HLTH-02", "title": "Shortage of Essential Free Medicines", "sla": "24 Hours", "semantic_anchor": "Out of stock essential medicines, insulin, anti-rabies vaccine at government dispensary. मुफ्त दवाइयां नहीं मिल रही, ওষুধ পাওয়া যাচ্ছে না।"},
                {"id": "HLTH-03", "title": "Ambulance Delay & Admission Refusal", "sla": "1 Hour (Critical)", "semantic_anchor": "108 emergency ambulance delayed, hospital refusing admission or demanding external tests. एम्बुलेंस समय पर नहीं पहुंची, অ্যাম্বুলেন্স দেরি করছে।"},
                {"id": "HLTH-04", "title": "Dengue, Malaria Outbreak & Fogging Request", "sla": "48 Hours", "semantic_anchor": "Severe mosquito breeding, dengue and malaria cases rising, urgent fogging needed. डेंगू मलेरिया और मच्छर का प्रकोप, ডেঙ্গু ও মশার উপদ্রব।"}
            ]
        },
        "Police & Law and Order": {
            "code": "DEPT-POLC",
            "description": "Public safety, women's protection, patrolling, noise control, and FIR grievances.",
            "sub_issues": [
                {"id": "POLC-01", "title": "Eve Teasing, Stalking & Women Safety Threat", "sla": "1 Hour (Critical)", "semantic_anchor": "Eve teasing, harassment of women and school girls, unsafe street corner. छेड़छाड़ और महिला सुरक्षा, ইভটিজিং ও মহিলাদের নিরাপত্তা।"},
                {"id": "POLC-02", "title": "Nighttime Theft, Snatching & Lack of Patrolling", "sla": "12 Hours", "semantic_anchor": "Mobile chain snatching, burglary at night, anti-social elements gathering, need police patrol. चोरी और छिनतई, এলাকায় চুরি ও ছিনতাই।"},
                {"id": "POLC-03", "title": "Illegal Encroachment & Late-Night Noise", "sla": "24 Hours", "semantic_anchor": "Loud DJ music late at night, illegal footpath encroachment blocking traffic. तेज आवाज में डीजे और अतिक्रमण, গভীর রাতে উচ্চস্বরে মাইক।"},
                {"id": "POLC-04", "title": "Delay in FIR Registration & Inaction", "sla": "48 Hours", "semantic_anchor": "Police station refusing to register FIR or delaying investigation on complaint. थाने में एफआईआर दर्ज नहीं हो रही, থানায় অভিযোগ নিচ্ছে না।"}
            ]
        },
        "Municipal Certificates": {
            "code": "DEPT-CERT",
            "description": "Civil registration records including birth, death, marriage certificates, and licenses.",
            "sub_issues": [
                {"id": "CERT-01", "title": "Birth Certificate Spelling Correction & Delay", "sla": "5 Days", "semantic_anchor": "Wrong name or date of birth on birth certificate, correction pending. जन्म प्रमाण पत्र में नाम गलत है, জন্ম সার্টিফিকেটে ভুল।"},
                {"id": "CERT-02", "title": "Death Certificate Issuance Pending", "sla": "3 Days", "semantic_anchor": "Delay in issuing death certificate after hospital verification. मृत्यु प्रमाण पत्र नहीं बन रहा, ডেথ সার্টিফিকেট আটকে আছে।"},
                {"id": "CERT-03", "title": "Marriage & Residence Certificate Delay", "sla": "7 Days", "semantic_anchor": "Domicile, income, caste, or marriage certificate verification pending. निवास और आय प्रमाण पत्र लंबित है, রেসিডেন্স সার্টিফিকেট দেরি।"},
                {"id": "CERT-04", "title": "Trade License & Property Tax Mutation", "sla": "7 Days", "semantic_anchor": "Shop trade license renewal stuck, municipal holding tax name transfer pending. ट्रेड लाइसेंस और प्रॉपर्टी टैक्स, ট্রেড লাইসেন্স সমস্যা।"}
            ]
        },
        "Land Records & Revenue": {
            "code": "DEPT-LAND",
            "description": "Land mutation, RoR/Khata records, boundary demarcation, and revenue administration.",
            "sub_issues": [
                {"id": "LAND-01", "title": "Land Mutation & Khata / Porcha Record Error", "sla": "15 Days", "semantic_anchor": "Land mutation pending after registry, wrong owner name in Khata / Porcha records. जमीन दाखिल खारिज में गलती, জমির মিউটেশন ও পর্চায় ভুল।"},
                {"id": "LAND-02", "title": "Illegal Land Grabbing & Encroachment", "sla": "48 Hours", "semantic_anchor": "Illegal occupation of private or government land, boundary wall demolition. जमीन पर अवैध कब्जा, অবৈধভাবে জমি দখল।"},
                {"id": "LAND-03", "title": "Agricultural Land Survey & Demarcation", "sla": "15 Days", "semantic_anchor": "Official land measurement pending at Tehsil / BLLRO office despite fee payment. जमीन की पैमाइश नहीं हो रही, জমির মাপজোক আটকে আছে।"},
                {"id": "LAND-04", "title": "Property Registry & Stamp Duty Portal Error", "sla": "7 Days", "semantic_anchor": "Sub-registrar slot booking issue, e-stamp verification failure, deed copy pending. रजिस्ट्री और स्टाम्प ड्यूटी समस्या, জমি রেজিস্ট্রি সমস্যা।"}
            ]
        },
        "Ration & Public Distribution System": {
            "code": "DEPT-PDS",
            "description": "Public Distribution System (PDS) food grain allocation, ration cards, and fair price shops.",
            "sub_issues": [
                {"id": "PDS-01", "title": "Ration Dealer Under-Weighing & Overcharging", "sla": "48 Hours", "semantic_anchor": "Fair price shop dealer giving less wheat and rice, charging extra money. राशन डीलर कम अनाज दे रहा है, রেশন দোকানদার কম মাল দিচ্ছে।"},
                {"id": "PDS-02", "title": "New Ration Card & Member Addition Pending", "sla": "15 Days", "semantic_anchor": "New ration card application or child name inclusion pending approval. नया राशन कार्ड नहीं बना, নতুন রেশন কার্ড আটকে আছে।"},
                {"id": "PDS-03", "title": "e-KYC & Biometric Mismatch at PDS Shop", "sla": "7 Days", "semantic_anchor": "Fingerprint authentication failing on e-POS machine, ration denied. राशन दुकान पर अंगूठा नहीं लग रहा, রেশনে বায়োমেট্রিক সমস্যা।"},
                {"id": "PDS-04", "title": "Poor Quality & Adulterated Ration Grains", "sla": "48 Hours", "semantic_anchor": "Rotten, insect-infested rice and wheat distributed at PDS ration shop. खराब और सड़ा हुआ राशन, পচা চাল ও গম দিচ্ছে।"}
            ]
        },
        "Pension & Provident Fund": {
            "code": "DEPT-PENS",
            "description": "EPFO retirement claims, social security pensions, and life certificate verification.",
            "sub_issues": [
                {"id": "PENS-01", "title": "EPF Withdrawal & PF Transfer Stuck", "sla": "10 Days", "semantic_anchor": "EPFO online claim under process for months, PF balance transfer rejected. पीएफ का पैसा फंसा हुआ है, পিএফ তোলার আবেদন আটকে আছে।"},
                {"id": "PENS-02", "title": "Old Age, Widow & Divyang Pension Stopped", "sla": "7 Days", "semantic_anchor": "Senior citizen old age pension, widow pension, or disability allowance not credited. वृद्धावस्था और विधवा पेंशन नहीं आ रही, বার্ধক্য ও বিধবা ভাতা বন্ধ।"},
                {"id": "PENS-03", "title": "Digital Life Certificate (Jeevan Pramaan) Issue", "sla": "5 Days", "semantic_anchor": "Pension stopped despite submitting Jeevan Pramaan life certificate. जीवन प्रमाण पत्र के बाद भी पेंशन बंद, লাইফ সার্টিফিকেট সমস্যা।"},
                {"id": "PENS-04", "title": "Employer Not Depositing Monthly PF Share", "sla": "15 Days", "semantic_anchor": "Company deducting PF from salary but not depositing in EPFO passbook. कंपनी पीएफ जमा नहीं कर रही, কোম্পানি পিএফ জমা দিচ্ছে না।"}
            ]
        },
        "Banking & Financial Services": {
            "code": "DEPT-BANK",
            "description": "Public banking services, KYC compliance, digital payment disputes, and credit schemes.",
            "sub_issues": [
                {"id": "BANK-01", "title": "Bank Account Frozen Due to KYC Delay", "sla": "48 Hours", "semantic_anchor": "Savings or pension account frozen despite submitting KYC documents at branch. केवाईसी अपडेट न होने से खाता बंद, কেওয়াইসি আপডেট না হওয়ায় অ্যাকাউন্ট বন্ধ।"},
                {"id": "BANK-02", "title": "Failed UPI / ATM Transaction Not Refunded", "sla": "5 Days", "semantic_anchor": "Amount debited during failed UPI payment or ATM cash dispense failure. एटीएम और यूपीआई से कटा पैसा वापस नहीं आया, এটিএম থেকে টাকা কেটে নিয়েছে।"},
                {"id": "BANK-03", "title": "Cyber Fraud Freeze & Unauthorized Deduction", "sla": "24 Hours", "semantic_anchor": "Unauthorized debit from account, cyber cell lien hold, fraudulent EMI deduction. खाते से अवैध कटौती और साइबर फ्रॉड, অ্যাকাউন্ট থেকে অবৈধ টাকা কাটা।"},
                {"id": "BANK-04", "title": "PM Mudra / KCC / Student Loan Delay", "sla": "10 Days", "semantic_anchor": "Bank manager delaying Kisan Credit Card, PM Mudra, or education loan disbursement. मुद्रा और किसान क्रेडिट कार्ड लोन में देरी, সরকারি লোন দিতে দেরি।"}
            ]
        },
        "Education & Schools": {
            "code": "DEPT-EDUC",
            "description": "Government schools, teaching staff availability, scholarships, and student welfare.",
            "sub_issues": [
                {"id": "EDUC-01", "title": "Teacher Shortage & Irregular Classes", "sla": "7 Days", "semantic_anchor": "Government school lacks subject teachers, teachers absent, classes not held. सरकारी स्कूल में शिक्षक नहीं हैं, সরকারি স্কুলে শিক্ষক নেই।"},
                {"id": "EDUC-02", "title": "Student Scholarship & Mid-Day Meal Delay", "sla": "10 Days", "semantic_anchor": "Student scholarship money not credited, poor quality mid-day meal food. छात्रवृत्ति का पैसा नहीं आया, ছাত্রছাত্রীদের স্কলারশিপ আটকে আছে।"},
                {"id": "EDUC-03", "title": "Broken School Building, Toilets & Water", "sla": "7 Days", "semantic_anchor": "Leaking classroom roof, broken school boundary wall, no clean drinking water or toilet. स्कूल की छत और शौचालय टूटा है, স্কুলের বাথরুম ও ছাদ ভাঙা।"},
                {"id": "EDUC-04", "title": "Free Textbooks, Uniform & Bicycle Delay", "sla": "10 Days", "semantic_anchor": "Academic session started but free textbooks, uniform, or bicycle not distributed. मुफ्त किताबें और यूनिफॉर्म नहीं मिली, বিনামূল্যে বই ও ইউনিফর্ম দেয়নি।"}
            ]
        },
        "Employment & Labour": {
            "code": "DEPT-LABR",
            "description": "Worker wage protection, workplace safety, MGNREGA payments, and labour welfare.",
            "sub_issues": [
                {"id": "LABR-01", "title": "Non-Payment of Minimum Wages & Arrears", "sla": "5 Days", "semantic_anchor": "Factory owner or contractor withholding worker salary, paying below minimum wage. मजदूरों को न्यूनतम वेतन नहीं मिल रहा, শ্রমিকদের মজুরি আটকে রাখা হয়েছে।"},
                {"id": "LABR-02", "title": "MGNREGA Job Card & Rural Wage Delay", "sla": "7 Days", "semantic_anchor": "100 days MGNREGA rural employment work completed but wages not credited. मनरेगा मजदूरी का भुगतान रुका है, একশো দিনের কাজের টাকা ঢোকেনি।"},
                {"id": "LABR-03", "title": "Unsafe Workplace & Factory Accident Hazard", "sla": "24 Hours (Critical)", "semantic_anchor": "No safety gear for construction workers, hazardous factory conditions. कारखाने में सुरक्षा उपकरण नहीं हैं, কারখানায় শ্রমিকদের নিরাপত্তা নেই।"},
                {"id": "LABR-04", "title": "e-Shram & Labour Welfare Card Pending", "sla": "10 Days", "semantic_anchor": "Construction worker labour card renewal stuck, welfare scheme rejected. श्रमिक कार्ड नवीनीकरण लंबित है, শ্রমিক কার্ডের সুবিধা মিলছে না।"}
            ]
        },
        "Corruption & Bribery": {
            "code": "DEPT-CORR",
            "description": "Anti-corruption vigilance, bribery demands, extortion, and tout interference.",
            "sub_issues": [
                {"id": "CORR-01", "title": "Official / Clerk Demanding Bribe", "sla": "24 Hours (Vigilance)", "semantic_anchor": "Government clerk or officer demanding illegal bribe money to approve application. काम करने के लिए रिश्वत मांगी जा रही है, ফাইল পাস করার জন্য ঘুষ চাইছে।"},
                {"id": "CORR-02", "title": "Middleman / Tout Interference in Office", "sla": "48 Hours", "semantic_anchor": "Dalal and unauthorized agents running parallel counter outside RTO or tehsil. सरकारी दफ्तर में दलालों का कब्जा, সরকারি অফিসে দালালচক্র।"},
                {"id": "CORR-03", "title": "Substandard Public Work & Tender Kickback", "sla": "72 Hours", "semantic_anchor": "Contractor using poor quality material in road or drain construction, fake billing. घटिया निर्माण सामग्री और ठेकेदार भ्रष्टाचार, নিম্নমানের কাজের দুর্নীতি।"},
                {"id": "CORR-04", "title": "Illegal Extortion & Fake Penalty Harassment", "sla": "24 Hours (Vigilance)", "semantic_anchor": "Inspector demanding illegal hafta without issuing official receipt. बिना रसीद अवैध वसूली और जुर्माना, অবৈধভাবে টাকা আদায়।"}
            ]
        }
    },
    "emergency_hazard_anchors": [
        "Live high voltage electric wire hanging loose on road electrocution danger",
        "Electric transformer sparking fire smoke explosion hazard near residential houses",
        "Open uncovered manhole or deep unbarricaded pit causing fatal road accidents",
        "Bridge wall or school roof collapsing structural danger to human life",
        "Contaminated sewage mixed drinking water causing acute illness and epidemic outbreak",
        "Hospital emergency ward has no doctor critical patient life in danger",
        "Eve teasing stalking violent harassment women safety threat on dark street",
        "सड़क पर बिजली का नंगा तार लटक रहा है करंट लगने से जान का खतरा है",
        "खुला मैनहोल और बिना बैरिकेड का गहरा गड्ढा रोज जानलेवा एक्सीडेंट हो रहा है",
        "নর্দমার নোংরা জল পানীয় জলের সাথে মিশে যাচ্ছে মানুষ অসুস্থ হয়ে পড়ছে",
        "রাস্তায় হাই ভোল্টেজ ইলেকট্রিক তার ঝুলছে যেকোনো সময় প্রাণহানি ঘটতে পারে",
        "சாலையில் உயர் அழுத்த மின்சார கம்பி அறுந்து தொங்குகிறது உயிருக்கு ஆபத்து",
        "రోడ్డుపై మ్యాన్ హోల్ తెరిచి ఉంది ప్రాణాంతక ప్రమాదాలు జరుగుతున్నాయి",
        "रस्त्यावर उघडे मॅनहोल आणि विजेची तार लोंबकळत आहे जीवितहानीचा धोका आहे",
        "રોડ પર જીવંત વીજ વાયર લટકી રહ્યો છે કરંટ લાગવાનો ગંભીર ભય છે"
    ]
}

with open("data/sub_issues_and_hazards.json", "w", encoding="utf-8") as f:
    json.dump(taxonomy_and_hazards, f, ensure_ascii=False, indent=2)

print(f"SUCCESS!")
print(f"1. data/master_complaints.csv -> {len(master)} rows across {master['language'].nunique()} language tags (all 22 Indian languages + English)")
print(f"2. data/eval_queries.csv      -> {len(eval_df)} unseen test queries")
print(f"3. data/sub_issues_and_hazards.json -> 14 departments, 56 sub-issues, 15 hazard anchors")
