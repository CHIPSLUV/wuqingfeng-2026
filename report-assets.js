(() => {
  const groups = ["封面", "地图与角色", "月度卡片", "转场与卧室", "计数接口"];
  const imageFormat = "PNG、WebP 或 JPEG，单项 ≤ 2 MiB";
  const empty = () => ({ schemaVersion: 1, replacements: {} });
  const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const isText = (value, max = 2000) => typeof value === "string" && value.length <= max && Boolean(value.trim());
  const color = value => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
  const seasons = ["spring", "summer", "autumn", "winter"];

  function catalog(base) {
    const slots = [];
    const add = (id, name, group, type, preview, original, format, set, check) => {
      slots.push({ id, name, group: groups[group], type, preview, original, format, set, check });
    };
    const image = (id, name, group, preview, original, dimensions) =>
      add(id, name, group, "image", preview, original, dimensions + " · " + imageFormat, null, validImage);
    const copy = (id, name, group, preview, key, limit = 2000) =>
      add(id, name, group, "text", preview, base.copy[key], "纯文本，最多 " + limit + " 字",
        (config, value) => { config.copy[key] = value; }, value => isText(value, limit));

    image("cover.background", "封面背景", 0, "cover", "原画由首月 Canvas 地图与封面渐层叠合。", "建议 3∶5 竖图，居中裁切");
    copy("cover.title", "封面标题", 0, "cover", "coverTitle", 90);
    copy("cover.description", "封面简介", 0, "cover", "coverDescription", 300);
    copy("cover.start", "封面主按钮", 0, "cover", "coverStart", 36);
    copy("cover.badge", "封面短标", 0, "cover", "coverBadge", 48);

    const names = ["春季", "夏季", "秋季", "冬季", "休眠夜景"];
    [...seasons, "night"].forEach((season, index) => {
      image("map.background." + season, names[index] + "地图底图", 1, "map:" + season,
        "原画由 Canvas 绘制天空、地景与季节装饰。", "建议 3∶5 竖图，居中裁切");
    });
    image("character.qingfeng.idle", "吴青峰 · 站立", 1, "character:idle", "Canvas 原绘角色，脚底居中对齐。", "建议透明底 3∶4，脚底居中");
    image("character.qingfeng.jump", "吴青峰 · 跳跃", 1, "character:jump", "Canvas 原绘跳跃姿势。", "建议透明底 3∶4，落点居中");
    image("character.qingfeng.clap", "吴青峰 · 击掌", 1, "character:clap", "Canvas 原绘击掌姿势。", "建议透明底 3∶4，面向右侧");
    image("tile.work", "营业月 · 机关地砖", 1, "tile:work", "Canvas 原绘砖面与翻转动画。", "建议透明底 78∶42，月份由页面绘制");
    image("tile.sleep", "休眠月 · 机关地砖", 1, "tile:sleep", "Canvas 原绘砖面与翻转动画。", "建议透明底 78∶42，月份由页面绘制");
    image("scene.miniBed", "休眠地图 · 床与人物", 1, "map:night", "Canvas 原绘小游戏中的床、被子和睡姿。", "建议透明底 64∶35");

    for (const [index, month] of base.months.entries()) {
      const label = month.month + " 月";
      const id = "month." + month.month;
      const preview = "month:" + month.month;
      if (month.partner) {
        image("character." + month.partner.id, label + "搭档 · " + month.partner.name, 1,
          "partner:" + month.month, "按当前搭档配色在 Canvas 中绘制。", "建议透明底 3∶4，脚底居中，正面朝右");
        const { name, hair, coat, scarf } = month.partner;
        add(id + ".partner", label + "搭档姓名与配色", 2, "config", "partner:" + month.month, { name, hair, coat, scarf },
          "JSON 对象。颜色格式 #RRGGBB", (config, value) => { Object.assign(config.months[index].partner, value); },
          value => exactKeys(value, ["name", "hair", "coat", "scarf"]) && isText(value.name, 40)
            && [value.hair, value.coat, value.scarf].every(color));
      }
      const { season, tileColor, tileSide } = month;
      add(id + ".look", label + "季节与地砖配色", 2, "config", "mapmonth:" + month.month, { season, tileColor, tileSide },
        "season 为 spring / summer / autumn / winter，颜色格式 #RRGGBB",
        (config, value) => { Object.assign(config.months[index], value); },
        value => exactKeys(value, ["season", "tileColor", "tileSide"]) && seasons.includes(value.season)
          && color(value.tileColor) && color(value.tileSide));
      add(id + ".title", label + "标题", 2, "text", preview, month.title, "纯文本，最多 90 字",
        (config, value) => { config.months[index].title = value; }, value => isText(value, 90));
      add(id + ".cards", label + "事件卡片", 2, "config", preview, month.cards,
        "JSON 数组，可增删或调序，至少保留 1 张。日期、标题、正文必填",
        (config, value) => { config.months[index].cards = value; }, validCards);
    }

    image("scene.fireworks", "岁末烟花背景", 3, "fireworks", "原画由 Canvas 绘制夜空，烟花粒子为独立动效。", "建议 3∶5 竖图，居中裁切");
    image("scene.shutter", "转场木窗 · 窗扇", 3, "shutter", "原窗扇由 CSS 绘制，两扇分别移开。", "单扇竖图，左右共用");
    image("scene.bedroom", "卧室 · 墙面与地板", 3, "bedroom", "Canvas 原绘墙面和地板。窗、床与闹钟各自独立。", "建议 3∶5 竖图，居中裁切");
    image("scene.window", "卧室 · 窗户", 3, "bedroom", "Canvas 原绘窗框、窗格和窗外太阳。", "建议透明底 174∶126");
    image("scene.bed", "卧室 · 床与睡姿", 3, "bedroom", "Canvas 原绘床架、人物和被子。", "建议透明底 190∶90");
    image("scene.alarm", "卧室 · 闹钟", 3, "bedroom", "Canvas 原绘双铃闹钟。", "建议透明底 40∶40");
    copy("fireworks.title", "烟花标题", 3, "fireworks", "fireworksTitle", 80);
    copy("fireworks.description", "烟花说明", 3, "fireworks", "fireworksDescription", 120);
    copy("bedroom.quote", "卧室开场台词", 3, "bedroom", "bedroomQuote", 180);
    copy("bedroom.wake", "拍闹钟按钮", 3, "bedroom", "wakeButton", 36);
    copy("bedroom.wakeHint", "拍闹钟提示", 3, "bedroom", "wakeHint", 60);
    copy("bedroom.tuck", "盖被子按钮", 3, "bedroom", "tuckButton", 36);
    copy("bedroom.replay", "重游按钮", 3, "bedroom", "replayButton", 36);
    for (const [id, label, key] of [["wake", "拍闹钟", "wakeReplies"], ["tuck", "盖被子", "tuckReplies"]]) {
      add("bedroom." + id + "Replies", label + "随机回复", 3, "config", "bedroom", base[key],
        "JSON 字符串数组，1–20 条", (config, value) => { config[key] = value; },
        value => Array.isArray(value) && value.length >= 1 && value.length <= 20 && value.every(item => isText(item, 180)));
    }
    add("counter.apiBase", "计数服务地址", 4, "api", "bedroom", "",
      "同源路径 /api/v1、HTTPS 完整地址，或本机 HTTP。GET /snapshot，POST /batches。留空沿用旧接口。",
      (config, value) => { config.counterApi.apiBase = value.replace(/\/$/, ""); }, validApi);
    return slots;
  }

  function exactKeys(value, keys, optional = []) {
    return isObject(value) && keys.every(key => Object.hasOwn(value, key))
      && Object.keys(value).every(key => keys.includes(key) || optional.includes(key));
  }

  function validCards(cards) {
    return Array.isArray(cards) && cards.length >= 1 && cards.length <= 20 && cards.every(card =>
      exactKeys(card, ["date", "heading", "body"], ["dialogue", "sleepLine"])
      && isText(card.date, 50) && isText(card.heading, 150) && isText(card.body, 2000)
      && (!Object.hasOwn(card, "sleepLine") || isText(card.sleepLine, 200))
      && (!Object.hasOwn(card, "dialogue") || (
        exactKeys(card.dialogue, ["qf", "partnerName", "partner"])
        && Object.values(card.dialogue).every(value => isText(value, 200)))));
  }

  function validImage(value) {
    if (typeof value !== "string" || value.length > 2_796_230) return false;
    if (/^data:image\/(?:png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)) return true;
    return /^(?:\.\/)?assets\/(?:[\w-]+\/)*[\w.-]+\.(?:png|webp|jpe?g)$/i.test(value);
  }

  function validApi(value) {
    if (value === "") return true;
    if (!isText(value, 500) || /[\s\\]/.test(value)) return false;
    if (/^\/(?:[\w-]+\/)*[\w-]+\/?$/.test(value)) return true;
    try {
      const url = new URL(value);
      const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
      return !url.username && !url.password && !url.search && !url.hash
        && (url.protocol === "https:" || (local && url.protocol === "http:"));
    } catch {
      return false;
    }
  }

  function validate(base, manifest) {
    if (!exactKeys(manifest, ["schemaVersion", "replacements"]) || manifest.schemaVersion !== 1
      || !isObject(manifest.replacements)) throw new Error("清单须包含 schemaVersion: 1 和 replacements。");
    const items = new Map(catalog(base).map(slot => [slot.id, slot]));
    let size = 0;
    for (const [id, value] of Object.entries(manifest.replacements)) {
      const slot = items.get(id);
      if (!slot) throw new Error("清单有未知素材项：" + id);
      if (!slot.check(value)) throw new Error(slot.name + "格式不符合要求。");
      if (slot.type === "image") size += value.length;
    }
    if (size > 16_000_000) throw new Error("清单内嵌图片总量过大，请改用 assets/ 文件路径。");
    return manifest;
  }

  function apply(base, manifest) {
    validate(base, manifest);
    const config = structuredClone(base);
    const images = {};
    for (const slot of catalog(base)) {
      if (!Object.hasOwn(manifest.replacements, slot.id)) continue;
      const value = structuredClone(manifest.replacements[slot.id]);
      if (slot.type === "image") images[slot.id] = value;
      else slot.set(config, value);
    }
    return { config, images };
  }

  globalThis.YearAssets = { groups, empty, catalog, validate, apply };
})();
