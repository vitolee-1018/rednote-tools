(function (global) {
  'use strict';

  var CC = global.ColorChallenge = global.ColorChallenge || {};

  // 60 个无商标经典真实口红色号（6 大真实美妆色系 × 10 支 × 4 种质地，绝无蓝/绿等非口红色）
  var LIPSTICK_SHADES = [
    // 1. 番茄橘棕（101-110）
    { id: '101', code: '#101', name: '烂番茄红', family: 'tomato', finish: 'gloss', hex: '#B8332A', tag: '黄皮显白王者' },
    { id: '102', code: '#102', name: '冰糖柿子', family: 'tomato', finish: 'gloss', hex: '#C94A32', tag: '元气玻璃唇' },
    { id: '103', code: '#103', name: '赤茶橘棕', family: 'tomato', finish: 'velvet', hex: '#A6442E', tag: '秋冬氛围感' },
    { id: '104', code: '#104', name: '焦糖枫叶', family: 'tomato', finish: 'satin', hex: '#9E3E26', tag: '高级暗红棕' },
    { id: '105', code: '#105', name: '胡萝卜橘', family: 'tomato', finish: 'matte', hex: '#D15430', tag: '明快元气橘' },
    { id: '106', code: '#106', name: '糖渍山楂', family: 'tomato', finish: 'gloss', hex: '#B52D2C', tag: '酸甜果汁红' },
    { id: '107', code: '#107', name: '陶土红棕', family: 'tomato', finish: 'velvet', hex: '#943B2B', tag: '日杂文艺泥' },
    { id: '108', code: '#108', name: '琥珀暖橘', family: 'tomato', finish: 'satin', hex: '#C65936', tag: '焦糖清透橘' },
    { id: '109', code: '#109', name: '铁锈砖红', family: 'tomato', finish: 'matte', hex: '#8E2E24', tag: '复古港风砖红' },
    { id: '110', code: '#110', name: '落日甜橙', family: 'tomato', finish: 'gloss', hex: '#D6633D', tag: '夏日汽水橘' },

    // 2. 复古正红（201-210）
    { id: '201', code: '#201', name: '蓝调正红', family: 'crimson', finish: 'matte', hex: '#B2182B', tag: '女明星红毯色' },
    { id: '202', code: '#202', name: '复古丝绒红', family: 'crimson', finish: 'matte', hex: '#961B26', tag: '法式暗调丝绒' },
    { id: '203', code: '#203', name: '苹果糖红', family: 'crimson', finish: 'gloss', hex: '#C92836', tag: '减龄果汁红' },
    { id: '204', code: '#204', name: '车厘子酒红', family: 'crimson', finish: 'gloss', hex: '#7F1B2B', tag: '御姐气场全开' },
    { id: '205', code: '#205', name: '玛萨拉红棕', family: 'crimson', finish: 'satin', hex: '#852B31', tag: '微醺红酒棕' },
    { id: '206', code: '#206', name: '勃艮第深红', family: 'crimson', finish: 'velvet', hex: '#6E1A26', tag: '暗夜冷艳红' },
    { id: '207', code: '#207', name: '朱砂正红', family: 'crimson', finish: 'satin', hex: '#BE2328', tag: '中式明艳大红' },
    { id: '208', code: '#208', name: '红梨糖浆', family: 'crimson', finish: 'gloss', hex: '#A82132', tag: '清透冰糖红' },
    { id: '209', code: '#209', name: '黑樱桃丝绒', family: 'crimson', finish: 'matte', hex: '#731C28', tag: '高级冷暗樱桃' },
    { id: '210', code: '#210', name: '石榴宝石红', family: 'crimson', finish: 'gloss', hex: '#C4223B', tag: '明媚显白石榴' },

    // 3. 玫瑰豆沙（301-310）
    { id: '301', code: '#301', name: '干枯玫瑰', family: 'rose', finish: 'velvet', hex: '#B36B70', tag: '全网爆款灰粉' },
    { id: '302', code: '#302', name: '烟熏豆沙', family: 'rose', finish: 'matte', hex: '#A15E66', tag: '清冷知性豆沙' },
    { id: '303', code: '#303', name: '白桃乌龙粉', family: 'rose', finish: 'gloss', hex: '#CE8389', tag: '早八伪素颜' },
    { id: '304', code: '#304', name: '树莓玫瑰', family: 'rose', finish: 'satin', hex: '#A83852', tag: '冷调明艳玫红' },
    { id: '305', code: '#305', name: '灰粉冷茶', family: 'rose', finish: 'velvet', hex: '#B87A82', tag: '莫兰迪低饱和' },
    { id: '306', code: '#306', name: '玫瑰红茶', family: 'rose', finish: 'gloss', hex: '#AF525D', tag: '温柔富家千金' },
    { id: '307', code: '#307', name: '豆沙奶冻', family: 'rose', finish: 'gloss', hex: '#C4777E', tag: '水光清透豆沙' },
    { id: '308', code: '#308', name: '木质玫瑰', family: 'rose', finish: 'matte', hex: '#9A545B', tag: '气质轻熟木粉' },
    { id: '309', code: '#309', name: '无花果粉棕', family: 'rose', finish: 'satin', hex: '#A75E62', tag: '韩系纯欲无花果' },
    { id: '310', code: '#310', name: '荔枝蔷薇', family: 'rose', finish: 'gloss', hex: '#CC6F7B', tag: '初恋清甜蔷薇' },

    // 4. 乌龙奶茶（401-410）
    { id: '401', code: '#401', name: '乌龙奶茶', family: 'milktea', finish: 'velvet', hex: '#BA7D6A', tag: '温柔姐姐奶咖' },
    { id: '402', code: '#402', name: '烤奶肉桂', family: 'milktea', finish: 'matte', hex: '#A66956', tag: '烘焙焦棕感' },
    { id: '403', code: '#403', name: '杏仁奶咖', family: 'milktea', finish: 'satin', hex: '#C48C78', tag: '米杏浅奶调' },
    { id: '404', code: '#404', name: '蜜桃乌龙', family: 'milktea', finish: 'gloss', hex: '#D4897B', tag: '粉橘水润清透' },
    { id: '405', code: '#405', name: '泰式奶橘', family: 'milktea', finish: 'velvet', hex: '#C26F53', tag: '焦糖奶橘调' },
    { id: '406', code: '#406', name: '太妃榛果', family: 'milktea', finish: 'satin', hex: '#995C4B', tag: '浓郁秋日奶棕' },
    { id: '407', code: '#407', name: '焦糖拿铁', family: 'milktea', finish: 'matte', hex: '#8F5445', tag: '美拉德高级棕' },
    { id: '408', code: '#408', name: '海盐奶杏', family: 'milktea', finish: 'velvet', hex: '#C99382', tag: '柔雾淡颜裸杏' },
    { id: '409', code: '#409', name: '伯爵红茶冻', family: 'milktea', finish: 'gloss', hex: '#B46A5B', tag: '清透冰茶红棕' },
    { id: '410', code: '#410', name: '烤栗暖棕', family: 'milktea', finish: 'velvet', hex: '#9F5D4A', tag: '软糯栗子泥' },

    // 5. 浆果梅子（501-510）
    { id: '501', code: '#501', name: '冰透浆果', family: 'berry', finish: 'gloss', hex: '#8F2442', tag: '冷白皮天菜' },
    { id: '502', code: '#502', name: '甜酷梅子', family: 'berry', finish: 'matte', hex: '#872B49', tag: '浓郁雾面红梅' },
    { id: '503', code: '#503', name: '红酒桑葚', family: 'berry', finish: 'satin', hex: '#731F38', tag: '暗夜醇厚酒红' },
    { id: '504', code: '#504', name: '玫瑰莓果', family: 'berry', finish: 'gloss', hex: '#A43A59', tag: '清透玫调莓果' },
    { id: '505', code: '#505', name: '蔓越莓果酱', family: 'berry', finish: 'gloss', hex: '#9E2A4B', tag: '酸甜显白浆果' },
    { id: '506', code: '#506', name: '冷调覆盆子', family: 'berry', finish: 'matte', hex: '#992F52', tag: '女团亮眼玫梅' },
    { id: '507', code: '#507', name: '黑加仑红茶', family: 'berry', finish: 'velvet', hex: '#7C263F', tag: '微醺暗调黑莓' },
    { id: '508', code: '#508', name: '微醺杨梅', family: 'berry', finish: 'gloss', hex: '#8E2D45', tag: '夏日冰镇杨梅' },
    { id: '509', code: '#509', name: '酒渍野莓', family: 'berry', finish: 'satin', hex: '#6F2037', tag: '哥特丝缎深梅' },
    { id: '510', code: '#510', name: '绯红树莓', family: 'berry', finish: 'velvet', hex: '#B13B5E', tag: '明媚柔雾莓粉' },

    // 6. 樱花西柚（601-610）
    { id: '601', code: '#601', name: '嫩粉樱花', family: 'coral', finish: 'gloss', hex: '#DF8E9B', tag: '春日清透嫩粉' },
    { id: '602', code: '#602', name: '元气西柚', family: 'coral', finish: 'gloss', hex: '#E06B63', tag: '春夏果汁西柚' },
    { id: '603', code: '#603', name: '珊瑚蜜橘', family: 'coral', finish: 'satin', hex: '#DA6758', tag: '暖调缎光蜜橘' },
    { id: '604', code: '#604', name: '裸杏伪素颜', family: 'coral', finish: 'velvet', hex: '#CC8B7E', tag: '柔和裸杏唇泥' },
    { id: '605', code: '#605', name: '水蜜桃冰茶', family: 'coral', finish: 'gloss', hex: '#DF7F79', tag: '清甜多汁桃粉' },
    { id: '606', code: '#606', name: '草莓奶昔', family: 'coral', finish: 'velvet', hex: '#DB7886', tag: '软萌减龄粉嫩' },
    { id: '607', code: '#607', name: '白桃气泡', family: 'coral', finish: 'gloss', hex: '#E38A88', tag: '玻璃唇初恋粉' },
    { id: '608', code: '#608', name: '粉橘郁金香', family: 'coral', finish: 'satin', hex: '#D96F6B', tag: '法式优雅暖粉' },
    { id: '609', code: '#609', name: '奶油杏桃', family: 'coral', finish: 'velvet', hex: '#D48373', tag: '低饱和元气杏' },
    { id: '610', code: '#610', name: '血橙苏打', family: 'coral', finish: 'gloss', hex: '#DA5E52', tag: '活力透亮血橙' }
  ];

  var FINISH_LABELS = {
    gloss: '镜面水光',
    velvet: '柔雾唇泥',
    matte: '丝绒哑光',
    satin: '缎光绸缎'
  };

  var SHADE_FAMILIES = [
    { key: 'all', label: '全色系', shortLabel: '全色系', hex: '#C93B43', desc: '60 支全网热卖口红综合试炼' },
    { key: 'tomato', label: '番茄橘棕', shortLabel: '番茄橘棕', hex: '#B8332A', desc: '烂番茄 / 冰糖柿子 / 赤茶橘棕' },
    { key: 'crimson', label: '复古正红', shortLabel: '复古正红', hex: '#B2182B', desc: '蓝调正红 / 车厘子 / 丝绒暗红' },
    { key: 'rose', label: '玫瑰豆沙', shortLabel: '玫瑰豆沙', hex: '#B36B70', desc: '干枯玫瑰 / 烟熏豆沙 / 灰粉冷茶' },
    { key: 'milktea', label: '乌龙奶茶', shortLabel: '乌龙奶茶', hex: '#BA7D6A', desc: '乌龙奶茶 / 烤奶肉桂 / 杏仁奶咖' },
    { key: 'berry', label: '浆果梅子', shortLabel: '浆果梅子', hex: '#8F2442', desc: '冰透浆果 / 甜酷梅子 / 红酒桑葚' },
    { key: 'coral', label: '樱花西柚', shortLabel: '樱花西柚', hex: '#E06B63', desc: '嫩粉樱花 / 元气西柚 / 珊瑚蜜橘' }
  ];

  // 9 档趣味段位体系（全线高定口红色系主题色卡）
  var RANK_TIERS = [
    {
      level: 1,
      minScore: 0,
      name: '直男审美天花板',
      en: 'MONOCHROME LEGEND',
      hex: '#9E938B',
      quote: '「在你眼里口红只有一种颜色：红色。建议立刻把手机交给闺蜜抢救！」'
    },
    {
      level: 2,
      minScore: 800,
      name: '死亡芭比粉受害者',
      en: 'NEON SURVIVOR',
      hex: '#DF7A9D',
      quote: '「色差大过天，你却云淡风轻。买大牌口红前千万别自己盲选！」'
    },
    {
      level: 3,
      minScore: 1800,
      name: '素颜色感萌新',
      en: 'SOFT DAILY TONE',
      hex: '#CC967A',
      quote: '「日常伪素颜够用，但遇上赤茶橘和烂番茄还是会瞬间瞳孔地震！」'
    },
    {
      level: 4,
      minScore: 3200,
      name: '口红试色进阶生',
      en: 'SHADE CURATOR',
      hex: '#C86D51',
      quote: '「一眼识破姐妹色小心机！离美妆区大佬只差三支冷门色号的距离。」'
    },
    {
      level: 5,
      minScore: 5500,
      name: '美妆区课代表',
      en: 'BEAUTY EDITOR',
      hex: '#B8332A',
      quote: '「专柜 BA 见了都要递试色卡！干枯玫瑰和烟熏豆沙逃不过你的法眼。」'
    },
    {
      level: 6,
      minScore: 9000,
      name: '高定秀场买手',
      en: 'ATELIER BUYER',
      hex: '#8F2442',
      quote: '「极近的口红姐妹色照样秒杀！你握着的不是口红，是审美话语权。」'
    },
    {
      level: 7,
      minScore: 14000,
      name: '人间潘通',
      en: 'LIVING PANTONE',
      hex: '#C69B53',
      quote: '「行走的国际色卡本卡！镜面水光下的微妙冷暖偏色都拿捏得死死的。」'
    },
    {
      level: 8,
      minScore: 21000,
      name: '顶级调色大师',
      en: 'MASTER COLORIST',
      hex: '#681D2E',
      quote: '「地狱级 6×6 口红微色差如履平地！建议直接入职彩妆实验室调新色。」'
    },
    {
      level: 9,
      minScore: 30000,
      name: '传说级四色视者',
      en: 'TETRACHROMAT GOD',
      hex: '#26181A',
      quote: '「怀疑你长了传说中的第四种视锥细胞！全网 0.5% 的神级口红色感传说。」'
    }
  ];

  function getRankTier(score) {
    var chosen = RANK_TIERS[0];
    for (var i = 0; i < RANK_TIERS.length; i += 1) {
      if (score >= RANK_TIERS[i].minScore) {
        chosen = RANK_TIERS[i];
      }
    }
    return chosen;
  }

  function getNextRankTier(score) {
    for (var i = 0; i < RANK_TIERS.length; i += 1) {
      if (RANK_TIERS[i].minScore > score) {
        return RANK_TIERS[i];
      }
    }
    return null;
  }

  function getShadesByFamily(familyKey) {
    if (!familyKey || familyKey === 'all') return LIPSTICK_SHADES.slice();
    var out = [];
    for (var i = 0; i < LIPSTICK_SHADES.length; i += 1) {
      if (LIPSTICK_SHADES[i].family === familyKey) {
        out.push(LIPSTICK_SHADES[i]);
      }
    }
    return out.length > 0 ? out : LIPSTICK_SHADES.slice();
  }

  function getFamilyMeta(familyKey) {
    for (var i = 0; i < SHADE_FAMILIES.length; i += 1) {
      if (SHADE_FAMILIES[i].key === familyKey) return SHADE_FAMILIES[i];
    }
    return SHADE_FAMILIES[0];
  }

  CC.Data = {
    LIPSTICK_SHADES: LIPSTICK_SHADES,
    FINISH_LABELS: FINISH_LABELS,
    SHADE_FAMILIES: SHADE_FAMILIES,
    RANK_TIERS: RANK_TIERS,
    getRankTier: getRankTier,
    getNextRankTier: getNextRankTier,
    getShadesByFamily: getShadesByFamily,
    getFamilyMeta: getFamilyMeta
  };
}(window));