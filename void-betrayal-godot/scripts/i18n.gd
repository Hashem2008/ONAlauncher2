## Arabic / English texts. L.t("key") or L.t("key", [arg]).
class_name L
extends RefCounted

static var lang := "ar"

const T := {
	"ar": {
		"title": "VOID BETRAYAL", "dropship": "سفينة الانتظار", "room_settings": "إعدادات الغرفة",
		"map": "الخريطة", "map_name": "محطة أورورا", "players": "اللاعبين", "mode": "النمط", "classic": "كلاسيك",
		"traitors": "الخونة", "privacy": "الخصوصية", "local": "محلية", "edit": "تعديل", "start": "ابدأ",
		"host": "المضيف", "waiting": "بانتظار اللاعبين...", "need": "يلزم %d لاعبين على الأقل", "ping": "البنق",
		"use": "استخدم", "customize": "تخصيص", "report": "إبلاغ", "kill": "قتل", "vent": "فتحة", "settings": "الإعدادات",
		"wardrobe": "خزانة الملابس", "close": "إغلاق", "bots": "البوتات", "kill_cd": "تبريد القتل", "tasks_n": "عدد المهام",
		"shhh": "صه...", "crew": "طاقم", "traitor": "خائن", "crew_intro": "يوجد %d خائن بيننا", "crew_intro_n": "يوجد %d خونة بيننا",
		"mates": "زملاؤك الخونة", "total_tasks": "إجمالي المهام", "fake_tasks": "مهام وهمية: اقتل وابقَ مخفياً",
		"ghost": "أنت شبح: أكمل مهامك لتساعد الطاقم", "who": "من هو الخائن؟", "discuss": "النقاش", "voting": "التصويت",
		"skip": "تخطي", "vote": "صوّت", "voted": "صوّت", "body_reported": "تم الإبلاغ عن جثة!", "emergency": "اجتماع طارئ!",
		"was_traitor": "%s كان الخائن", "not_traitor": "%s لم يكن الخائن", "no_eject": "لم يُطرد أحد (تعادل أو تخطٍّ)",
		"remain": "الخونة المتبقون: %d", "victory": "النصر", "defeat": "الهزيمة", "crew_win": "فاز الطاقم",
		"traitor_win": "فاز الخونة", "by_tasks": "أكملوا كل المهام", "by_votes": "طردوا كل الخونة", "by_kills": "قتلوا الطاقم",
		"back": "العودة للسفينة", "killed": "تم قتلك!", "dead": "ميت", "lang": "English",
		"wires": "إصلاح الأسلاك", "swipe": "تمرير البطاقة", "asteroids": "تدمير النيازك", "download": "تنزيل البيانات",
		"upload": "رفع البيانات", "scan": "الفحص الطبي", "fuelfill": "تعبئة الوقود", "fuelpour": "صب الوقود",
		"manifold": "فتح المشعب", "garbage": "إفراغ النفايات", "align": "ضبط المحرك", "chart": "رسم المسار", "shields": "تفعيل الدروع",
		"hold": "اضغط مطولاً", "drag_card": "اسحب البطاقة لآخرها", "connect": "اضغط سلكاً ثم نفس لونه", "shoot": "اضغط على النيازك",
		"cool": "انتظر", "starting": "تبدأ خلال",
		"type_msg": "اكتب رسالة...", "qc_where": "أين؟", "qc_sus": "مشبوه!", "qc_skip": "لنتخطَّ", "qc_safe": "أنا بريء", "i_voted": "صوّت",
	},
	"en": {
		"title": "VOID BETRAYAL", "dropship": "DROPSHIP", "room_settings": "ROOM SETTINGS",
		"map": "MAP", "map_name": "Aurora Station", "players": "PLAYERS", "mode": "MODE", "classic": "Classic",
		"traitors": "TRAITORS", "privacy": "PRIVACY", "local": "LOCAL", "edit": "EDIT", "start": "START",
		"host": "HOST", "waiting": "WAITING FOR PLAYERS...", "need": "Need at least %d players", "ping": "PING",
		"use": "USE", "customize": "CUSTOMIZE", "report": "REPORT", "kill": "KILL", "vent": "VENT", "settings": "SETTINGS",
		"wardrobe": "WARDROBE", "close": "Close", "bots": "Bots", "kill_cd": "Kill cooldown", "tasks_n": "Tasks",
		"shhh": "Shhh...", "crew": "CREW", "traitor": "TRAITOR", "crew_intro": "There is %d Traitor among us", "crew_intro_n": "There are %d Traitors among us",
		"mates": "Your fellow traitors", "total_tasks": "TOTAL TASKS", "fake_tasks": "Fake tasks: kill and stay hidden",
		"ghost": "You are a ghost: finish your tasks", "who": "Who is the Traitor?", "discuss": "Discussion", "voting": "Voting",
		"skip": "SKIP", "vote": "VOTE", "voted": "voted", "body_reported": "Dead body reported!", "emergency": "Emergency meeting!",
		"was_traitor": "%s was the Traitor", "not_traitor": "%s was not the Traitor", "no_eject": "No one was ejected",
		"remain": "Traitors remaining: %d", "victory": "VICTORY", "defeat": "DEFEAT", "crew_win": "Crew wins",
		"traitor_win": "Traitors win", "by_tasks": "all tasks done", "by_votes": "all traitors ejected", "by_kills": "the crew was eliminated",
		"back": "Back to Dropship", "killed": "You were killed!", "dead": "dead", "lang": "العربية",
		"wires": "Fix Wiring", "swipe": "Swipe Card", "asteroids": "Clear Asteroids", "download": "Download Data",
		"upload": "Upload Data", "scan": "Med Scan", "fuelfill": "Fill Fuel", "fuelpour": "Fuel Engines",
		"manifold": "Unlock Manifold", "garbage": "Empty Garbage", "align": "Align Engine", "chart": "Chart Course", "shields": "Prime Shields",
		"hold": "Hold the button", "drag_card": "Drag the card to the end", "connect": "Tap a wire, then the same colour", "shoot": "Tap the asteroids",
		"cool": "Wait", "starting": "Starting in",
		"type_msg": "Type a message...", "qc_where": "Where?", "qc_sus": "Sus!", "qc_skip": "Let's skip", "qc_safe": "I'm innocent", "i_voted": "VOTED",
	},
}

static func t(key: String, args: Array = []) -> String:
	var s: String = T[lang].get(key, T["en"].get(key, key))
	return s % args if args.size() > 0 else s
