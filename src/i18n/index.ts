import { useSyncExternalStore } from "react";
import type { Instrument, Tier } from "../instruments/types";
import itemTranslationsJson from "./itemTranslations.json";

export type LangMode = "zh" | "bilingual" | "en";

const STORAGE_KEY = "psyche_lang_mode";

export const ITEM_TRANSLATIONS: Record<string, string> = itemTranslationsJson;

export interface InstrumentZhMeta {
  name: string;
  shortName: string;
  description: string;
}

export const INSTRUMENT_ZH: Record<string, InstrumentZhMeta> = {
  "ipip-neo-60": {
    name: "IPIP-NEO-60 简明五大性格测验",
    shortName: "大五人格（精简版）",
    description: "涵盖 30 个细分构面（每构面 2 题）的简明五大性格量表。适合快速筛检；若需更高精确度，建议使用 NEO-120 或 NEO-300。",
  },
  "crt-7": {
    name: "认知反思测验 (CRT-7)",
    shortName: "认知反思",
    description: "评估抑制直觉错误反应、改以审慎分析得出正确答案的倾向。",
  },
  "ncs-18": {
    name: "认知需求量表 (NCS-18)",
    shortName: "认知需求",
    description: "评估参与并享受高强度认知思考活动的倾向。",
  },
  rosenberg: {
    name: "罗森伯格自尊量表 (RSES)",
    shortName: "自尊量表",
    description: "通过对自我正向与负向感受的评估，衡量整体自我价值感。",
  },
  sd3: {
    name: "简短黑暗三联征量表 (SD3)",
    shortName: "黑暗三联征",
    description: "评估三种具社会疏离性的人格特质：马基维利主义、自恋与精神病态倾向。",
  },
  "phq8-gad7": {
    name: "PHQ-8 忧郁 + GAD-7 焦虑筛检",
    shortName: "情绪筛检 (PHQ/GAD)",
    description: "忧郁（PHQ-8）与广泛性焦虑（GAD-7）的简明筛检工具。请回想过去两周内，您有多常受到以下问题的困扰？",
  },
  "ecr-r": {
    name: "亲密关系经历量表修订版 (ECR-R)",
    shortName: "成人依附",
    description: "从两个维度评估成人依附型态：依附焦虑（害怕被遗弃）与依附回避（对亲密感到不自在）。",
  },
  "erq-10": {
    name: "情绪调节问卷 (ERQ-10)",
    shortName: "情绪调节",
    description: "评估两种情绪调节策略：认知重评（重新诠释情境）与表达抑制（隐藏情绪表现）。",
  },
  "iri-28": {
    name: "人际反应指数量表 (IRI-28)",
    shortName: "同理心指针",
    description: "将同理心拆解为四个维度：幻想（对虚构角色的情感投射）、观点取替（认知同理）、同理关怀（对他人的情感共鸣）及个人困扰（面对他人苦痛时的自我焦虑）。",
  },
  "self-monitoring-18": {
    name: "自我监控量表修订版 (18 题)",
    shortName: "自我监控",
    description: "衡量个体观察并控制自身表现行为与自我呈现的程度。高分代表擅长视场合调整的「社交变色龙」；低分代表跨情境表现高度一致。",
  },
  "loc-ie4": {
    name: "内外控信念简表 (IE-4)",
    shortName: "控制信念",
    description: "极简版控制点评估：内控（结果源于自身行动）与外控（结果受外在力量支配）。",
  },
  "grit-s": {
    name: "简明恒毅力量表 (Grit-S)",
    shortName: "恒毅力",
    description: "评估恒毅力——对长期目标的持续热情与坚持。包含两个分量表：努力毅力（持续推进）与兴趣一致性（长期专注于同一目标）。",
  },
  "riasec-48": {
    name: "RIASEC 霍兰德职业兴趣测验",
    shortName: "职业兴趣",
    description: "评估霍兰德六种职业兴趣类型：实作型（R）、研究型（I）、艺术型（A）、社会型（S）、企业型（E）与事务型（C）。最高的前两至三项即组成您的霍兰德代码。",
  },
  "bpns-9": {
    name: "基本心理需求满足简表 (BPNS-9)",
    shortName: "心理需求",
    description: "依据自我决定论衡量三项基本心理需求的满足程度：自主性（自主意志）、胜任感（性能感）与归属感（人际链接）。",
  },
  "open-ended": {
    name: "自我反思开放问答",
    shortName: "质性反思",
    description: "用于质性人格分析的开放式问题。没有标准答案，请自由书写。",
  },
  "ipip-neo-300": {
    name: "IPIP-NEO-300 完整五大性格测验",
    shortName: "大五人格（300 题）",
    description: "NEO PI-R 的 300 题 IPIP 对应版本。与 NEO-120 同样涵盖 30 个细分构面，但每构面增至 10 题以提供极高精度。",
  },
  "hexaco-60": {
    name: "HEXACO-60 六维人格测验",
    shortName: "HEXACO 六维",
    description: "六因子人格模型，纳入大五人格未涵盖的「诚实—谦逊」维度，为 NEO 量表提供互补视角。",
  },
  swls: {
    name: "生活满意度量表 (SWLS)",
    shortName: "生活满意度",
    description: "评估个体对整体生活状态的主观认知评价，独立于短暂情绪或特定领域满意度。",
  },
  "aaq-ii": {
    name: "接纳与行动问卷第二版 (AAQ-II)",
    shortName: "心理弹性",
    description: "评估心理弹性——专注当下并依循内在价值选择坚持或调整行为的能力。高分代表较佳的心理弹性。",
  },
  "dweck-itis": {
    name: "内隐智力理论量表（成长思维）",
    shortName: "成长思维",
    description: "评估对智力可塑性的信念——认为智力是固定不变的（实体论）或可经培养发展的（增长／成长思维）。高分代表较强的成长思维。",
  },
  "cei-ii": {
    name: "好奇心与探索量表第二版 (CEI-II)",
    shortName: "好奇与探索",
    description: "从两个维度衡量特质好奇心：延伸探索（寻求新知识与新体验）与拥抱未知（愿意投入新奇与不确定性）。",
  },
  "ipip-neo-120": {
    name: "IPIP-NEO-120 五大性格测验",
    shortName: "大五人格（120 题）",
    description: "国际人格题库对 NEO PI-R 的 120 题标准实作，评估 5 大性格维度与 30 个细分构面。",
  },
  "hexaco-200": {
    name: "HEXACO-200 完整六维人格测验",
    shortName: "HEXACO（完整版）",
    description: "完整版 HEXACO 人格量表，含细分构面评估：6 大维度、24 个构面（每构面约 8 题），包含「诚实—谦逊」在内的深度性格评估。",
  },
  "grit-o": {
    name: "原始恒毅力量表 (Grit-O)",
    shortName: "恒毅力（完整版）",
    description: "完整 12 题恒毅力量表，衡量对长期目标的热情与坚持。输出三项指针：努力毅力、兴趣一致性与整体恒毅力总分。",
  },
  "bpns-21": {
    name: "基本心理需求满足与受挫量表 (BPNS-21)",
    shortName: "心理需求（完整版）",
    description: "同时评估自我决定论三项基本需求（自主、胜任、归属）的「满足」与「受挫」双向经验，共六个分量表。",
  },
  "levenson-ipc-24": {
    name: "Levenson IPC 控制点量表",
    shortName: "控制点 (Levenson)",
    description: "三维控制信念：内控（结果取决于自身行动）、有权势的他人（受权威人物影响）与机运（受运气／命运影响）。在完整版方案中取代 IE-4。",
  },
  "snyder-sm-25": {
    name: "原始自我监控量表 (Snyder 25 题)",
    shortName: "自我监控（完整版）",
    description: "原始 25 题自我监控量表，衡量个体观察并调控外显行为与自我形象的程度。高分＝社交变色龙；低分＝跨情境一致性高。",
  },
  "cat-big5": {
    name: "电脑适性大五人格测验 (CAT Big Five)",
    shortName: "CAT 大五适性",
    description: "采用 IRT 等级反应模型的五大性格细分构面电脑适性测验，动态挑选题目以最大化各构面测量精准度。",
  },
  "cat-hexaco": {
    name: "电脑适性 HEXACO 测验 (CAT HEXACO)",
    shortName: "CAT HEXACO 适性",
    description: "采用 IRT 等级反应模型的 HEXACO 人格细分构面电脑适性测验。",
  },
  "aot-13": {
    name: "积极开放思考量表 (AOT-13)",
    shortName: "积极开放思考",
    description: "衡量依据新证据查看自身信念、思考替代观点并修正看法的倾向——着重认知灵活性而非单纯审美经验开放性。",
  },
  "ius-12": {
    name: "不确定性容忍度简表 (IUS-12)",
    shortName: "不确定容忍度",
    description: "评估难以容忍模糊与未知状态的程度。含两分量表：预期焦虑（对未来不确定性的担忧）与抑制焦虑（面对不确定时的行动瘫痪）。",
  },
  "scs-26": {
    name: "自我悲悯量表 (SCS-26)",
    shortName: "自我悲悯",
    description: "评估自我悲悯的六个面向：善待自己 vs. 自我批判、共通人性 vs. 孤立感、正念觉察 vs. 过度认同。正负两极分开计分。",
  },
  "mfq-2": {
    name: "道德基础问卷第二版 (MFQ-2)",
    shortName: "道德基础",
    description: "评估对六种道德基础的认同度：关怀、结果平等、比例公平、忠诚、权威与纯洁。自原始 MFQ-30 升级而来，区分平等与比例原则。",
  },
  "frost-mps": {
    name: "Frost 多维完美主义量表 (FMPS)",
    shortName: "多维完美主义",
    description: "评估完美主义六个面向：过度在意错误、个人高标准、父母期望、父母批评、对行动的怀疑与条理组织。",
  },
  maas: {
    name: "正念注意觉察量表 (MAAS)",
    shortName: "正念觉察",
    description: "评估特质正念——在日常生活中对当下经验保持专注与觉察的倾向。题项描述「失神／分心」情境，出现频率越低代表正念越高。",
  },
  authenticity: {
    name: "真实性量表 (Authenticity Scale)",
    shortName: "真实性",
    description: "衡量真实性的三个面向：真实生活（依自我本色行事）、自我疏离（与真实自我脱节）及接受外在影响（迎合他人期待）。",
  },
  "tangney-scs": {
    name: "简明自控力完整量表 (Tangney SCS)",
    shortName: "自我控制",
    description: "评估特质自控力——抑制冲动与调节行为的能力。含两因子：克制力（主动克制冲动）与冲动性（难以调节行为）。高分代表较强的自控力。",
  },
  maximization: {
    name: "极大化决策量表 (Maximization Scale)",
    shortName: "极大化追求",
    description: "衡量追求「极大化」（穷尽搜索最佳选项）vs.「满意即可」（选第一个达标选项）的倾向。三分量表：高标准、搜索替代方案与决策困难。",
  },
  ztpi: {
    name: "津巴多时间观量表 (ZTPI)",
    shortName: "时间观",
    description: "评估个体对待时间的五种维度：过去消极（懊悔反刍）、过去积极（怀旧温暖）、现在享乐（及时行乐与随性）、现在宿命（无力感与听天由命）与未来取向（规划与目标导向）。",
  },
};

export const CAT_ZH: Record<string, string> = {
  Personality: "人格特质",
  Cognitive: "认知风格",
  Wellbeing: "心理健康与幸福感",
  Interpersonal: "人际交互",
  "Self-Regulation": "自我调节",
  Motivation: "动机与目标",
  "Values & Morals": "价值观与道德",
  "Decision Style": "决策风格",
  Qualitative: "质性开放问题",
};

export const TIER_ZH: Record<Tier, { label: string; estimatedItems: string; estimatedTime: string }> = {
  lite: { label: "精简版 (Lite)", estimatedItems: "约 260 题", estimatedTime: "约 35 分钟" },
  standard: { label: "标准版 (Standard)", estimatedItems: "约 590 题", estimatedTime: "约 80 分钟" },
  heavy: { label: "完整版 (Heavy)", estimatedItems: "约 1,070 题", estimatedTime: "约 150 分钟" },
};

export const SCALE_ZH: Record<string, string> = {
  Neuroticism: "神经质",
  Anxiety: "焦虑",
  Anger: "愤怒",
  Depression: "忧郁",
  "Self-Consciousness": "自我意识（羞怯敏感）",
  Immoderation: "难以节制（冲动）",
  Vulnerability: "脆弱度",
  Extraversion: "外向性",
  Friendliness: "友善",
  Gregariousness: "合群性",
  Assertiveness: "果断（主导性）",
  "Activity Level": "活力水准",
  "Excitement-Seeking": "寻求刺激",
  Cheerfulness: "乐观愉悦",
  Openness: "开放性",
  Imagination: "想像力",
  "Artistic Interests": "艺术兴趣",
  Emotionality: "情感丰富／情绪性",
  Adventurousness: "冒险性",
  Intellect: "思辨智性",
  Liberalism: "自由开放观念",
  Agreeableness: "亲和性",
  Trust: "信任感",
  Morality: "道德坦诚",
  Altruism: "利他助人",
  Cooperation: "合作顺从",
  Modesty: "谦逊",
  Sympathy: "同情共鸣",
  Conscientiousness: "尽责性",
  "Self-Efficacy": "自我性能",
  Orderliness: "条理性",
  Dutifulness: "尽职守分",
  "Achievement-Striving": "成就追求",
  "Self-Discipline": "自律性",
  Cautiousness: "审慎考量",
  "Analytic Thinking": "分析性思考",
  "Need for Cognition": "认知需求",
  "Self-Esteem": "自尊",
  Machiavellianism: "马基维利主义（权谋）",
  Narcissism: "自恋",
  Psychopathy: "精神病态倾向",
  "Depression (PHQ-8)": "忧郁指针 (PHQ-8)",
  "Anxiety (GAD-7)": "焦虑指针 (GAD-7)",
  "Attachment Anxiety": "依附焦虑",
  "Attachment Avoidance": "依附回避",
  "Cognitive Reappraisal": "认知重评",
  "Expressive Suppression": "表达抑制",
  Fantasy: "幻想投射",
  "Perspective Taking": "观点取替",
  "Empathic Concern": "同理关怀",
  "Personal Distress": "个人困扰",
  "Self-Monitoring": "自我监控",
  "Internal Locus": "内控信念",
  "External Locus": "外控信念",
  "Perseverance of Effort": "努力毅力",
  "Consistency of Interest": "兴趣一致性",
  Realistic: "实作型 (R)",
  Investigative: "研究型 (I)",
  Artistic: "艺术型 (A)",
  Social: "社会型 (S)",
  Enterprising: "企业型 (E)",
  Conventional: "事务型 (C)",
  Autonomy: "自主性",
  Competence: "胜任感",
  Relatedness: "归属感",
  "Qualitative Responses": "质性回答题数",
  "Total Word Count": "总字数统计",
  "Honesty-Humility": "诚实—谦逊",
  "Openness to Experience": "经验开放性",
  "Life Satisfaction": "生活满意度",
  "Psychological Flexibility": "心理弹性",
  "Growth Mindset": "成长思维",
  Stretching: "延伸探索",
  Embracing: "拥抱未知",
  Sincerity: "真诚性",
  Fairness: "公平正直",
  "Greed Avoidance": "不贪图财利",
  "Greed-Avoidance": "不贪图财利",
  Fearfulness: "恐惧敏感",
  Dependence: "情感依赖",
  Sentimentality: "感性多情",
  "Social Self-Esteem": "社交自尊",
  "Social Boldness": "社交胆量",
  Sociability: "交际性",
  Liveliness: "活泼度",
  Forgiveness: "宽恕宽容",
  Gentleness: "温和待人",
  Flexibility: "灵活妥协",
  Patience: "耐心沉着",
  Organization: "组织条理",
  Diligence: "勤勉投入",
  Perfectionism: "追求完美",
  Prudence: "审慎谨慎",
  "Aesthetic Appreciation": "审美欣赏",
  Inquisitiveness: "求知好奇",
  Creativity: "创造力",
  Unconventionality: "非传统性",
  "Overall Grit": "整体恒毅力",
  "Autonomy Satisfaction": "自主满足",
  "Autonomy Frustration": "自主受挫",
  "Competence Satisfaction": "胜任满足",
  "Competence Frustration": "胜任受挫",
  "Relatedness Satisfaction": "归属满足",
  "Relatedness Frustration": "归属受挫",
  Internal: "内控信念",
  "Powerful Others": "有权势的他人",
  Chance: "机运取向",
  "Actively Open-Minded Thinking": "积极开放思考",
  "Prospective Anxiety": "预期性焦虑",
  "Inhibitory Anxiety": "抑制性焦虑",
  "Self-Kindness": "善待自己",
  "Self-Judgment": "自我批判",
  "Common Humanity": "共通人性",
  Isolation: "孤立感",
  Mindfulness: "正念觉察",
  "Over-Identification": "过度认同",
  Care: "关怀",
  Equality: "平等",
  Proportionality: "比例公平",
  Loyalty: "忠诚",
  Authority: "权威",
  Purity: "纯洁",
  "Concern over Mistakes": "过度在意错误",
  "Personal Standards": "个人高标准",
  "Parental Expectations": "父母期望",
  "Parental Criticism": "父母批评",
  "Doubts about Actions": "对行动的怀疑",
  "Mindful Attention": "正念注意觉察",
  "Authentic Living": "真实生活",
  "Self-Alienation": "自我疏离",
  "Accepting External Influence": "接受外在影响",
  Restraint: "克制力",
  Impulsivity: "冲动性",
  "High Standards": "高标准要求",
  "Alternative Search": "搜索替代方案",
  "Decision Difficulty": "决策困难",
  "Past-Negative": "过去消极时间观",
  "Past-Positive": "过去积极时间观",
  "Present-Hedonistic": "现在享乐时间观",
  "Present-Fatalistic": "现在宿命时间观",
  Future: "未来取向时间观",
};

export const LABEL_ZH: Record<string, string> = {
  "Very Inaccurate": "非常不准确",
  "Moderately Inaccurate": "颇不准确",
  Neither: "普通 / 中立",
  "Moderately Accurate": "颇准确",
  "Very Accurate": "非常准确",
  "Extremely Uncharacteristic": "极不符合",
  "Somewhat Uncharacteristic": "有点不符合",
  Uncertain: "不确定",
  "Somewhat Characteristic": "有点符合",
  "Extremely Characteristic": "极为符合",
  "Strongly Disagree": "非常不同意",
  Disagree: "不同意",
  Agree: "同意",
  "Strongly Agree": "非常同意",
  "Not at all": "完全没有",
  "Several days": "有几天",
  "More than half the days": "超过一半的天数",
  "Nearly every day": "几乎每天",
  "Slightly Disagree": "有点不同意",
  Neutral: "中立",
  "Slightly Agree": "有点同意",
  "Does Not Describe Me Well": "不太符合我的描述",
  Slightly: "稍微符合",
  Moderately: "中等符合",
  Well: "蛮符合的",
  "Describes Me Very Well": "非常符合我",
  True: "是",
  False: "否",
  "Not at all like me": "完全不像我",
  "Not much like me": "不太像我",
  "Somewhat like me": "有点像我",
  "Mostly like me": "大多像我",
  "Very much like me": "非常像我",
  "Not at all true": "完全不符合",
  "Rarely true": "极少符合",
  "Seldom true": "很少符合",
  "Somewhat true": "有点符合",
  "Often true": "经常符合",
  "Usually true": "通常符合",
  "Very true": "非常符合",
  "Neither Agree nor Disagree": "既不同意也不反对",
  "Never True": "从未符合",
  "Very Seldom True": "极少符合",
  "Seldom True": "很少符合",
  "Sometimes True": "有时符合",
  "Frequently True": "经常符合",
  "Almost Always True": "几乎总是符合",
  "Always True": "总是符合",
  "Mostly Agree": "大致同意",
  "Mostly Disagree": "大致不同意",
  "Very Slightly or Not at All": "极少或完全没有",
  "A Little": "有一点",
  "Quite a Bit": "相当多",
  Extremely: "极为强烈",
  "Not true at all": "完全不真实",
  "Slightly true": "稍微真实",
  "Mostly true": "大多真实",
  "Completely true": "完全真实",
  "Completely Disagree": "完全不同意",
  "Completely Agree": "完全同意",
  "Not at All Characteristic of Me": "完全不是我的特征",
  "A Little Characteristic of Me": "有点是我的特征",
  "Somewhat Characteristic of Me": "颇为符合我的特征",
  "Very Characteristic of Me": "很符合我的特征",
  "Entirely Characteristic of Me": "完全是我的特征",
  "Almost Never": "几乎从不",
  Rarely: "很少",
  Sometimes: "有时",
  Often: "经常",
  "Almost Always": "几乎总是",
  "Very Frequently": "非常频繁",
  "Somewhat Frequently": "颇为频繁",
  "Somewhat Infrequently": "颇不频繁",
  "Very Infrequently": "极不频繁",
  "Does Not Describe Me at All": "完全无法描述我",
  "Does Not Describe Me": "不符合我的情况",
  "Slightly Does Not Describe Me": "稍微不符合我的情况",
  "Slightly Describes Me": "稍微符合我的情况",
  "Describes Me": "符合我的情况",
  "Not at All Like Me": "完全不像我",
  "A Little Like Me": "有点像我",
  "Somewhat Like Me": "颇像我",
  "Mostly Like Me": "大多像我",
  "Very Much Like Me": "非常像我",
  "Very Uncharacteristic": "非常不符合",
  Uncharacteristic: "不符合",
  Characteristic: "符合",
  "Very Characteristic": "非常符合",
};

export const SCORE_TIER_ZH = {
  veryHigh: "极高",
  high: "偏高",
  average: "中等",
  low: "偏低",
  veryLow: "极低",
} as const;

export const DASHBOARD_UI_ZH = {
  backToInstruments: "← 返回测验列表",
  loadingProfile: "正在加载人格文件...",
  profileDashboardTitle: "人格文件总览仪表板",
  profileDashboardEmpty: "导入综合心理侧写 JSON 以查看可视化分析结果。",
  importProfileBtn: "导入文件 JSON",
  profileHeaderTitle: "Psyche 心理侧写文件",
  loadDifferentProfile: "加载其他文件",
  importFromFileOption: "从文件导入...",
  invalidProfileJson: "无效的文件 JSON 格式",
  failedToLoadProfile: "加载文件失败",
  tabs: {
    overview: "总览",
    methods: "跨方法比对",
    facets: "构面比对",
    values: "价值观",
    cognitive: "认知与临床",
    extended: "延伸量表",
    corpus: "语料分析",
    persona: "人格模型",
    narrative: "完整报告",
  },
  domains: {
    O: "开放性 (Openness)",
    C: "尽责性 (Conscientiousness)",
    E: "外向性 (Extraversion)",
    A: "亲和性 (Agreeableness)",
    N: "神经质 (Neuroticism)",
  } as Record<string, string>,
  methods: {
    "self-report": "自陈量表 (IPIP-NEO-120)",
    interview: "半结构式访谈 (Peters & Matz)",
    "llm-claude": "LLM 语料推论 (Claude)",
    "llm-gpt": "LLM 语料推论 (GPT)",
    huggingface: "HuggingFace 模型 (BERT)",
  } as Record<string, string>,
  values: {
    self_direction: "自主创新 (Self-Direction)",
    stimulation: "刺激追求 (Stimulation)",
    hedonism: "享乐主义 (Hedonism)",
    achievement: "成就追求 (Achievement)",
    power: "权力影响 (Power)",
    security: "安全秩序 (Security)",
    conformity: "顺从规范 (Conformity)",
    tradition: "传统尊重 (Tradition)",
    benevolence: "仁慈关怀 (Benevolence)",
    universalism: "普世关怀 (Universalism)",
  } as Record<string, string>,
  sources: {
    academic: "学术写作",
    sms: "短信",
    messenger: "即时通信",
    chatgpt: "ChatGPT",
    claude_ai: "Claude AI",
  } as Record<string, string>,
  mediums: {
    "medium-formal": "正式文本",
    "medium-messaging": "通信对话",
    "medium-ai": "AI 对话",
  } as Record<string, string>,
  lexicalLevels: {
    high: "高",
    "above average": "高于平均",
    average: "平均",
    "below average": "低于平均",
    low: "低",
  } as Record<string, string>,
  personaSections: {
    communication: "沟通风格",
    decision_making: "决策模式",
    conflict_response: "冲突因应",
    motivation: "内核动机",
    epistemic_style: "知识与思辨风格",
    interpersonal: "人际交互",
  } as Record<string, string>,
} as const;

let currentLang: LangMode = (() => {
  try {
    const saved = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (saved === "zh" || saved === "bilingual" || saved === "en") return saved;
  } catch {
    // ignore storage errors in restricted environments
  }
  return "zh";
})();

const listeners = new Set<() => void>();

function syncDocumentMeta(lang: LangMode): void {
  if (typeof document === "undefined") return;
  document.documentElement.lang = lang === "en" ? "en" : "zh-CN";
  document.title =
    lang === "en"
      ? "Psyche — Psychometric Profiling"
      : lang === "bilingual"
        ? "Psyche — 心理计量侧写评估 (Psychometric Profiling)"
        : "Psyche — 心理计量侧写评估";
}

syncDocumentMeta(currentLang);

export function getLang(): LangMode {
  return currentLang;
}

export function setLang(lang: LangMode): void {
  if (currentLang === lang) return;
  currentLang = lang;
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, lang);
    }
  } catch {
    // ignore storage errors
  }
  syncDocumentMeta(lang);
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLang(): [LangMode, (lang: LangMode) => void] {
  const lang = useSyncExternalStore(subscribe, getLang, getLang);
  return [lang, setLang];
}

export function tItem(text: string, lang: LangMode): string {
  if (lang === "en") return text;
  return ITEM_TRANSLATIONS[text] ?? text;
}

export function tItemEnSub(text: string, lang: LangMode): string | null {
  if (lang !== "bilingual") return null;
  const zh = ITEM_TRANSLATIONS[text];
  return zh && zh !== text ? text : null;
}

export function tLabel(label: string, lang: LangMode): string {
  if (lang === "en") return label;
  return LABEL_ZH[label] ?? label;
}

export function tScale(name: string, lang: LangMode): string {
  if (lang === "en") return name;
  const zh = SCALE_ZH[name];
  if (!zh) return name;
  return lang === "bilingual" ? `${zh} (${name})` : zh;
}

export function tInst(
  inst: Pick<Instrument, "id" | "name" | "shortName" | "description">,
  lang: LangMode
): InstrumentZhMeta {
  if (lang === "en") {
    return {
      name: inst.name,
      shortName: inst.shortName,
      description: inst.description,
    };
  }
  const zh = INSTRUMENT_ZH[inst.id];
  if (!zh) {
    return {
      name: inst.name,
      shortName: inst.shortName,
      description: inst.description,
    };
  }
  if (lang === "bilingual") {
    return {
      name: zh.name === inst.name ? zh.name : `${zh.name} — ${inst.name}`,
      shortName: zh.shortName === inst.shortName ? zh.shortName : `${zh.shortName} (${inst.shortName})`,
      description: `${zh.description}\n${inst.description}`,
    };
  }
  return zh;
}

export function tCat(catName: string, lang: LangMode): string {
  if (lang === "en") return catName;
  const zh = CAT_ZH[catName];
  if (!zh) return catName;
  return lang === "bilingual" ? `${zh} / ${catName}` : zh;
}

export function tTier(tier: Tier, lang: LangMode) {
  if (lang === "en") {
    const enMeta: Record<Tier, { label: string; estimatedItems: string; estimatedTime: string }> = {
      lite: { label: "Lite", estimatedItems: "~260 items", estimatedTime: "~35 min" },
      standard: { label: "Standard", estimatedItems: "~590 items", estimatedTime: "~80 min" },
      heavy: { label: "Heavy", estimatedItems: "~1,070 items", estimatedTime: "~150 min" },
    };
    return enMeta[tier];
  }
  return TIER_ZH[tier];
}

export function tScoreTier(score: number, lang: LangMode): string {
  const en =
    score >= 80
      ? "Very High"
      : score >= 60
        ? "High"
        : score >= 40
          ? "Average"
          : score >= 20
            ? "Low"
            : "Very Low";
  if (lang === "en") return en;
  const zh =
    score >= 80
      ? SCORE_TIER_ZH.veryHigh
      : score >= 60
        ? SCORE_TIER_ZH.high
        : score >= 40
          ? SCORE_TIER_ZH.average
          : score >= 20
            ? SCORE_TIER_ZH.low
            : SCORE_TIER_ZH.veryLow;
  return lang === "bilingual" ? `${zh} (${en})` : zh;
}

/**
 * Counts CJK characters individually plus whitespace-delimited non-CJK words
 * for Chinese open-ended reflection progress feedback.
 */
export function countCjkAwareWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const cjkChars = trimmed.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g)?.length ?? 0;
  const nonCjk = trimmed
    .replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return cjkChars + nonCjk;
}
