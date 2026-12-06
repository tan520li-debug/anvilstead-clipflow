import type { VoiceoverVoice } from '../types/studio';

export interface VoicePersonaPreset {
  id: string;
  label: string;
  gender: 'female' | 'male';
  voice: VoiceoverVoice;
  tag: string;
  prompt: string;
}

export const DOUYIN_VOICE_PERSONAS: readonly VoicePersonaPreset[] = [
  {
    id: 'healing-sister',
    label: '治愈温柔小姐姐',
    gender: 'female',
    voice: 'Kore',
    tag: '情感/日常',
    prompt: '抖音高赞治愈系女声，声音贴耳温柔、带细腻气声与真实情绪起伏，短句轻柔连贯，句尾自然柔化',
  },
  {
    id: 'douyin-viral-girl',
    label: '抖音热推种草',
    gender: 'female',
    voice: 'Zephyr',
    tag: '带货/爆款',
    prompt: '高感染力抖音种草博主女声，语速轻快脆爽，关键卖点处情绪上扬强调，短句衔接干脆带笑意',
  },
  {
    id: 'cool-queen',
    label: '高冷御姐独白',
    gender: 'female',
    voice: 'Kore',
    tag: '金句/职场',
    prompt: '微低沉有磁性的成熟御姐女声，语气笃定克制又暗含情绪张力，短句利落、反问句略带锋芒',
  },
  {
    id: 'sweet-youth',
    label: '甜美元气少女',
    gender: 'female',
    voice: 'Zephyr',
    tag: '生活/美妆',
    prompt: '清亮甜美的元气少女声线，俏皮灵动、语气充满惊喜感与画面感，短句轻快有弹性',
  },
  {
    id: 'bestie-chat',
    label: '邻家闺蜜闲聊',
    gender: 'female',
    voice: 'Kore',
    tag: 'Vlog/分享',
    prompt: '像闺蜜面对面聊真心话一样松弛自然，带轻微气声与口语连读，绝对不要播音腔',
  },
  {
    id: 'smart-explainer-f',
    label: '知性干货女解说',
    gender: 'female',
    voice: 'Kore',
    tag: '科普/教程',
    prompt: '清晰利落、条理分明的知识博主女声，重点词精准微重音，节奏紧凑有说服力',
  },
  {
    id: 'cinema-literary-f',
    label: '文艺电影旁白',
    gender: 'female',
    voice: 'Kore',
    tag: '情绪/故事',
    prompt: '电影感文艺女声独白，低语贴耳、情感细腻克制，情绪转折处留白有呼吸感',
  },
  {
    id: 'magnetic-uncle',
    label: '磁性故事大叔',
    gender: 'male',
    voice: 'Charon',
    tag: '情感/人生',
    prompt: '抖音爆款烟嗓磁性大叔音，低沉醇厚、饱含沧桑与真诚共情，讲述故事层层递进、直击人心',
  },
  {
    id: 'sunny-vlog-boy',
    label: '阳光暖男 Vlog',
    gender: 'male',
    voice: 'Puck',
    tag: '日常/旅行',
    prompt: '清朗真诚的阳光大男孩声线，语气轻快自然带微笑，像跟好朋友边走边聊',
  },
  {
    id: 'hype-sales-male',
    label: '爆款激情带货男',
    gender: 'male',
    voice: 'Fenrir',
    tag: '强钩子/测评',
    prompt: '高能量短视频爆款男声，开场钩子冲击力强、重音干脆有力、节奏紧凑抓人注意力',
  },
  {
    id: 'midnight-radio-male',
    label: '深夜电台低音炮',
    gender: 'male',
    voice: 'Charon',
    tag: '治愈/睡前',
    prompt: '深夜情感电台低音炮男声，贴耳磁性、语调温润舒缓，句尾轻柔气声收束',
  },
  {
    id: 'suspense-doc-male',
    label: '悬疑纪录片旁白',
    gender: 'male',
    voice: 'Fenrir',
    tag: '反转/解说',
    prompt: '低沉克制的电影悬疑旁白，铺垫处压低声线、反转关键句突然提力，情绪张力拉满',
  },
  {
    id: 'funny-roast-male',
    label: '幽默吐槽脱口秀',
    gender: 'male',
    voice: 'Puck',
    tag: '搞笑/反转',
    prompt: '机智幽默的抖音吐槽男声，语调起伏夸张有反差感，短句接得紧、反问与停顿自带喜剧节奏',
  },
  {
    id: 'tech-review-male',
    label: '硬核科技测评男',
    gender: 'male',
    voice: 'Charon',
    tag: '数码/干货',
    prompt: '专业冷静又富有感染力的数码测评男声，表达干脆利落、对比观点语气分明',
  },
];

const FEMALE_VOICES = new Set<VoiceoverVoice>(['Kore', 'Zephyr']);

function findPersonaById(id: string): VoicePersonaPreset {
  return DOUYIN_VOICE_PERSONAS.find((p) => p.id === id) ?? DOUYIN_VOICE_PERSONAS[0];
}

/**
 * Automatically selects the best-matching Douyin emotional voice persona for the
 * AI-chosen base voice and script/emotion context.
 */
export function selectVoicePersonaForContext(params: {
  voice: VoiceoverVoice;
  emotionTag?: string;
  toneProfile?: string;
  contextText?: string;
  style?: string;
}): VoicePersonaPreset {
  const { voice, emotionTag = '', toneProfile = '', contextText = '', style = '' } = params;
  const combined = `${emotionTag} ${toneProfile} ${style} ${contextText}`.toLowerCase();
  const isFemale = FEMALE_VOICES.has(voice);

  if (isFemale) {
    if (/御姐|职场|清醒|金句|犀利|霸气|独立|反问|高级感/.test(combined)) {
      return findPersonaById('cool-queen');
    }
    if (/电影|文艺|悲伤|遗憾|孤独|回忆|思念|故事|旁白|纪录片|cinematic|melancholy/.test(combined)) {
      return findPersonaById('cinema-literary-f');
    }
    if (/干货|科普|教程|攻略|技巧|方法|步骤|原理|知识|教学|tutorial/.test(combined)) {
      return findPersonaById('smart-explainer-f');
    }
    if (/甜美|少女|美妆|穿搭|护肤|可爱|元气|约会|俏皮|beauty|cute/.test(combined)) {
      return findPersonaById('sweet-youth');
    }
    if (/种草|带货|好物|爆款|必买|抢购|推荐|性价比|测评|product-showcase|haul|deal/.test(combined)) {
      return findPersonaById('douyin-viral-girl');
    }
    if (/闺蜜|闲聊|日常|分享|姐妹|vlog|探店|咖啡|周末/.test(combined)) {
      return findPersonaById('bestie-chat');
    }
    return voice === 'Zephyr'
      ? findPersonaById('douyin-viral-girl')
      : findPersonaById('healing-sister');
  }

  // Male personas
  if (/悬疑|反转|揭秘|真相|纪录片|震撼|历史|暗黑|紧张|suspense|mystery/.test(combined)) {
    return findPersonaById('suspense-doc-male');
  }
  if (/搞笑|幽默|吐槽|反转|沙雕|段子|脱口秀|离谱|funny|comedy|humor/.test(combined)) {
    return findPersonaById('funny-roast-male');
  }
  if (/数码|科技|参数|测评|硬核|芯片|手机|电脑|汽车|干货|攻略|tech|review/.test(combined)) {
    return findPersonaById('tech-review-male');
  }
  if (/带货|爆款|抢购|限时|高燃|热血|燃炸|激情|冲|hook|hype|deal/.test(combined)) {
    return findPersonaById('hype-sales-male');
  }
  if (/深夜|睡前|电台|治愈|温柔|陪伴|晚安|安静|healing|calm/.test(combined)) {
    return findPersonaById('midnight-radio-male');
  }
  if (/故事|人生|感悟|情感|沧桑|回忆|遗憾|成长|父亲|男人|story|cinematic/.test(combined)) {
    return findPersonaById('magnetic-uncle');
  }
  if (/旅行|日常|美食|vlog|阳光|开心|活力|周末|探店|upbeat/.test(combined)) {
    return findPersonaById('sunny-vlog-boy');
  }

  if (voice === 'Puck') return findPersonaById('sunny-vlog-boy');
  if (voice === 'Fenrir') return findPersonaById('hype-sales-male');
  return findPersonaById('magnetic-uncle');
}
