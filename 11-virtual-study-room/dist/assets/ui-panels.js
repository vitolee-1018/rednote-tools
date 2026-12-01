(function (global) {
  'use strict';

  var Catalog = global.StudyCatalog;
  var RoomSync = global.RoomSyncEngine;
  var FocusEngine = global.FocusEngine;
  var Meta = global.MetaSystems;
  var AudioMixer = global.AudioMixer;
  var Renderer = global.SceneRenderer;
  var Icons = global.RednoteIcons;

  function $(id) { return document.getElementById(id); }

  function isItemEquipped(profile, item) {
    if (item.category === 'avatar') return profile.avatar.avatarId === item.avatarIdx;
    if (item.category === 'accessory') return profile.avatar.accId === item.accIdx;
    if (item.category === 'pet') return profile.avatar.petId === item.id;
    if (item.category === 'deskProp') return profile.desk.slots[item.slot] === item.id;
    return false;
  }

  function equipItem(profile, item) {
    if (item.category === 'avatar') profile.avatar.avatarId = item.avatarIdx;
    else if (item.category === 'accessory') profile.avatar.accId = item.accIdx;
    else if (item.category === 'pet') profile.avatar.petId = item.id;
    else if (item.category === 'deskProp') profile.desk.slots[item.slot] = item.id;
  }

  function setIconText(el, iconCls, text) {
    if (!el) return;
    el.textContent = '';
    if (iconCls) {
      var ic = document.createElement('span');
      ic.className = 'wc-icon wc-icon-sm ' + iconCls;
      ic.style.marginRight = '5px';
      el.appendChild(ic);
    }
    var txtNode = (typeof document.createTextNode === 'function')
      ? document.createTextNode(String(text || ''))
      : (function () { var s = document.createElement('span'); s.textContent = String(text || ''); return s; }());
    el.appendChild(txtNode);
  }

  function createPanels(host) {
    var shareBusy = false;

    async function runShareRewardFlow(btnEl, onGrant) {
      if (shareBusy) return;
      shareBusy = true;
      if (btnEl) btnEl.disabled = true;
      try {
        var fallbackTip = '';
        if (host.Bridge && typeof host.Bridge.shareMiniToolCard === 'function') {
          var sr = await host.Bridge.shareMiniToolCard();
          if (!sr || !sr.ok) {
            if (sr && (sr.reason === 'version' || sr.reason === 'unavailable')) {
              fallbackTip = '请点右上角「···」分享给同桌，已为你送上本次福利~';
            } else if (sr && sr.errCode === 15503) {
              host.showToast('今日分享唤起已达上限（10 次/天），明天再来吧~');
              return;
            } else if (sr && sr.errCode === 15502) {
              host.showToast('分享面板唤起失败，请确认处于全屏模式后重试');
              return;
            } else {
              host.showToast((sr && sr.message) || '分享面板唤起失败，请确认处于全屏模式后重试');
              return;
            }
          }
        }
        await onGrant(fallbackTip);
      } finally {
        shareBusy = false;
        if (btnEl) btnEl.disabled = false;
      }
    }

    function setupModalFrame(title, tabs, activeKey, onSelect) {
      var titleEl = $('modalTitle');
      var tabsEl = $('modalTabs');
      var bodyEl = $('modalBody');
      if (titleEl) {
        if (title && typeof title === 'object') setIconText(titleEl, title.icon, title.text);
        else titleEl.textContent = title || '';
      }
      if (tabsEl) {
        tabsEl.textContent = '';
        if (Array.isArray(tabs) && tabs.length) {
          tabsEl.classList.remove('hidden');
          for (var i = 0; i < tabs.length; i += 1) {
            (function (tab) {
              var b = document.createElement('button');
              b.type = 'button';
              b.className = 'tab-btn' + (tab.key === activeKey ? ' active' : '');
              if (tab.icon) setIconText(b, tab.icon, tab.label);
              else b.textContent = tab.label;
              b.addEventListener('click', function () {
                if (typeof onSelect === 'function') onSelect(tab.key);
              });
              tabsEl.appendChild(b);
            }(tabs[i]));
          }
        } else {
          tabsEl.classList.add('hidden');
        }
      }
      if (bodyEl) bodyEl.textContent = '';
      return bodyEl;
    }

    function renderDeskModal() {
      var profile = host.getProfile();
      var runtime = host.getRuntime();
      var body = setupModalFrame({ icon: 'wc-shop', text: '我的桌搭与小卖部' }, [
        { key: 'avatar', label: '形象' },
        { key: 'accessory', label: '饰品' },
        { key: 'pet', label: '桌宠' },
        { key: 'deskProp', label: '摆件' },
        { key: 'shop', label: '小卖部' },
        { key: 'code', label: '暗号' }
      ], runtime.deskTab, function (key) {
        if (key === 'code') {
          host.openInputModalSafe(function () { runtime.deskTab = 'code'; renderDeskModal(); });
        } else {
          runtime.deskTab = key;
          renderDeskModal();
        }
      });
      if (!body) return;

      if (runtime.deskTab === 'shop') { renderWorkshopShop(body, profile); return; }
      if (runtime.deskTab === 'code') { renderSecretCodeTab(body, profile); return; }

      if (runtime.deskTab === 'avatar') {
        var nickCard = document.createElement('div');
        nickCard.className = 'card-box';
        var nl = document.createElement('div');
        nl.style.cssText = 'font-size:12px;font-weight:700;margin-bottom:6px;color:#5B3E2B;';
        nl.textContent = '我的学友代号（用于打卡照与评论区招搭子）';
        var nRow = document.createElement('div');
        nRow.style.cssText = 'display:flex;align-items:center;';
        var nInp = document.createElement('input');
        nInp.type = 'text'; nInp.className = 'text-input'; nInp.maxLength = 12;
        nInp.value = profile.nickname || '';
        nInp.placeholder = '输入你的昵称（最多12字）';
        nInp.style.marginRight = '8px';
        var nSave = document.createElement('button');
        nSave.type = 'button'; nSave.className = 'btn-primary-sm'; nSave.textContent = '保存';
        nSave.addEventListener('click', function () {
          profile.nickname = String(nInp.value || '').trim().slice(0, 12);
          host.persistProfile();
          host.showToast('学友代号已更新~');
        });
        nRow.appendChild(nInp); nRow.appendChild(nSave);
        nickCard.appendChild(nl); nickCard.appendChild(nRow);
        body.appendChild(nickCard);
      }

      var catItems = Catalog.ITEMS.filter(function (it) { return it.category === runtime.deskTab; });
      var grid = document.createElement('div');
      grid.className = 'grid-2';

      for (var i = 0; i < catItems.length; i += 1) {
        (function (item) {
          var owned = profile.compendium.unlockedIds.indexOf(item.id) >= 0;
          var equipped = isItemEquipped(profile, item);
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'grid-2-item' + (equipped ? ' equipped' : '') + (!owned ? ' locked' : '');

          var top = document.createElement('div');
          var rar = document.createElement('span');
          rar.className = 'tag-rarity rar-' + item.rarity;
          rar.textContent = item.rarity;
          top.appendChild(rar);
          var nm = document.createElement('strong');
          nm.textContent = item.name;
          top.appendChild(nm);
          btn.appendChild(top);

          var desc = document.createElement('div');
          desc.style.cssText = 'font-size:11px;color:#8A6B52;margin:4px 0 6px 0;';
          desc.textContent = item.desc;
          btn.appendChild(desc);

          var st = document.createElement('div');
          st.style.cssText = 'font-size:11px;font-weight:700;color:' + (equipped ? '#C95B42' : (owned ? '#5E8E5C' : '#9A785B')) + ';';
          if (equipped) st.textContent = '✓ 已摆上书桌';
          else if (owned) st.textContent = '点击换上';
          else if (item.source === 'checkin_day7') st.textContent = '首轮签到第7天赠送';
          else st.textContent = '盲盒获取 / ' + Catalog.GACHA_CONFIG.exchangeShards[item.rarity] + '星尘兑换';
          btn.appendChild(st);

          btn.addEventListener('click', function () {
            if (!owned) {
              if (item.source === 'blindbox') {
                var ex = Meta.exchangeByShards(profile.gacha, profile.compendium.unlockedIds, profile.compendium.newIds, item);
                if (ex.ok) {
                  equipItem(profile, item);
                  host.showToast('星尘兑换成功！已换上「' + item.name + '」');
                  host.persistProfile();
                  host.updateHudAndDots();
                  host.syncSelfHeartbeat();
                  renderDeskModal();
                  host.renderStageCanvas();
                } else {
                  host.showToast(ex.message);
                }
              } else {
                host.showToast('完成首轮第 7 天签到即可免费领橘猫团子~');
              }
              return;
            }
            equipItem(profile, item);
            AudioMixer.playUiClick();
            host.showToast('已换上「' + item.name + '」');
            host.persistProfile();
            host.syncSelfHeartbeat();
            renderDeskModal();
            host.renderStageCanvas();
          });
          grid.appendChild(btn);
        }(catItems[i]));
      }
      body.appendChild(grid);
    }

    function renderWorkshopShop(body, profile) {
      var snackCard = document.createElement('div');
      snackCard.className = 'card-box';
      var petId = profile.avatar.petId;
      var aff = (petId && profile.avatar.petAffinity[petId]) || { lv: 1, exp: 0 };
      var needExp = Math.min(5, aff.lv || 1);
      var lvText = aff.lv >= 10
        ? 'Lv.10 MAX · 满级挚友（继续投喂可获暖心互动）'
        : ('Lv.' + aff.lv + '/10 (' + (aff.exp || 0) + '/' + needExp + ')');
      var sTitle = document.createElement('div');
      sTitle.style.cssText = 'font-weight:800;font-size:14px;margin-bottom:4px;';
      sTitle.textContent = '桌宠零食罐（' + lvText + ' · 免费库存 ' + (profile.snacks || 0) + ' 份）';
      var sDesc = document.createElement('div');
      sDesc.style.cssText = 'font-size:12px;color:#8A6B52;margin-bottom:8px;';
      sDesc.textContent = '优先消耗免费零食罐，否则消耗 80 币或 15 星尘（当前星尘：' + (profile.gacha.shards || 0) + '）';
      var sBtns = document.createElement('div');
      var bCoin = document.createElement('button');
      bCoin.type = 'button'; bCoin.className = 'btn-primary-sm'; bCoin.style.marginRight = '8px';
      bCoin.textContent = (profile.snacks || 0) > 0 ? '免费投喂×1' : '80 币投喂';
      bCoin.addEventListener('click', function () {
        var res = Meta.feedPetSnack(profile, false);
        host.showToast(res.message);
        if (res.ok) { host.persistProfile(); host.updateHudAndDots(); renderDeskModal(); }
      });
      var bShard = document.createElement('button');
      bShard.type = 'button'; bShard.className = 'btn-secondary-sm';
      bShard.textContent = '15 星尘投喂';
      bShard.addEventListener('click', function () {
        var res = Meta.feedPetSnack(profile, true);
        host.showToast(res.message);
        if (res.ok) { host.persistProfile(); host.updateHudAndDots(); renderDeskModal(); }
      });
      sBtns.appendChild(bCoin);
      if ((profile.snacks || 0) <= 0) sBtns.appendChild(bShard);
      snackCard.appendChild(sTitle); snackCard.appendChild(sDesc); snackCard.appendChild(sBtns);
      body.appendChild(snackCard);

      var tHead = document.createElement('div');
      tHead.style.cssText = 'font-weight:800;font-size:13px;margin:10px 0 6px 0;';
      tHead.textContent = '桌面氛围桌垫（纯矢量渲染）';
      body.appendChild(tHead);
      var tGrid = document.createElement('div');
      tGrid.className = 'grid-2';
      for (var i = 0; i < Catalog.WORKBENCH_THEMES.length; i += 1) {
        (function (th) {
          var owned = profile.desk.ownedThemes.indexOf(th.id) >= 0;
          var eq = profile.desk.themeId === th.id;
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'grid-2-item' + (eq ? ' equipped' : '');
          var nm = document.createElement('div'); nm.style.fontWeight = '700'; nm.textContent = th.name;
          var info = document.createElement('div');
          info.style.cssText = 'font-size:11px;color:#8A6B52;margin-top:4px;';
          info.textContent = eq ? '✓ 使用中' : (owned ? '点击铺上' : (th.price + ' 专注币解锁'));
          btn.appendChild(nm); btn.appendChild(info);
          btn.addEventListener('click', function () {
            var res = Meta.buyWorkbenchTheme(profile, th.id);
            host.showToast(res.message);
            if (res.ok) { host.persistProfile(); host.updateHudAndDots(); host.renderStageCanvas(); renderDeskModal(); }
          });
          tGrid.appendChild(btn);
        }(Catalog.WORKBENCH_THEMES[i]));
      }
      body.appendChild(tGrid);

      var stHead = document.createElement('div');
      stHead.style.cssText = 'font-weight:800;font-size:13px;margin:12px 0 6px 0;';
      stHead.textContent = '限定打卡出片印章（400 币或 40 星尘）';
      body.appendChild(stHead);
      var stGrid = document.createElement('div');
      stGrid.className = 'grid-2';
      for (var j = 0; j < Catalog.PHOTO_STAMPS.length; j += 1) {
        (function (st) {
          var owned = profile.desk.ownedStamps.indexOf(st.id) >= 0;
          var eq = profile.desk.selectedStamp === st.id;
          var box = document.createElement('div');
          box.className = 'grid-2-item' + (eq ? ' equipped' : '');
          var nm = document.createElement('div'); nm.style.cssText = 'font-weight:800;color:' + st.color + ';';
          nm.textContent = '「' + st.name + '」';
          box.appendChild(nm);
          var act = document.createElement('div'); act.style.marginTop = '6px';
          if (owned) {
            var useBtn = document.createElement('button');
            useBtn.type = 'button'; useBtn.className = 'btn-secondary-sm';
            useBtn.textContent = eq ? '已选用' : '选用此章';
            useBtn.addEventListener('click', function () {
              profile.desk.selectedStamp = st.id;
              host.persistProfile(); renderDeskModal(); host.showToast('已选用印章「' + st.name + '」');
            });
            act.appendChild(useBtn);
          } else if (st.source && st.source !== 'shop') {
            var hintEl = document.createElement('div');
            hintEl.style.cssText = 'font-size:11px;color:#9A785B;';
            hintEl.textContent = st.hint || '成就解锁';
            act.appendChild(hintEl);
          } else {
            var b1 = document.createElement('button');
            b1.type = 'button'; b1.className = 'btn-primary-sm'; b1.style.marginRight = '4px'; b1.textContent = '400币';
            b1.addEventListener('click', function () {
              var res = Meta.buyPhotoStamp(profile, st.id, false);
              host.showToast(res.message);
              if (res.ok) { host.persistProfile(); host.updateHudAndDots(); renderDeskModal(); }
            });
            var b2 = document.createElement('button');
            b2.type = 'button'; b2.className = 'btn-secondary-sm'; b2.textContent = '40星尘';
            b2.addEventListener('click', function () {
              var res = Meta.buyPhotoStamp(profile, st.id, true);
              host.showToast(res.message);
              if (res.ok) { host.persistProfile(); host.updateHudAndDots(); renderDeskModal(); }
            });
            act.appendChild(b1); act.appendChild(b2);
          }
          box.appendChild(act);
          stGrid.appendChild(box);
        }(Catalog.PHOTO_STAMPS[j]));
      }
      body.appendChild(stGrid);
    }

    function renderSecretCodeTab(body, profile) {
      var box = document.createElement('div');
      box.className = 'card-box';
      var title = document.createElement('div');
      title.style.cssText = 'font-weight:800;font-size:14px;margin-bottom:6px;';
      title.textContent = '博主粉丝福利暗号';
      var desc = document.createElement('div');
      desc.style.cssText = 'font-size:12px;color:#8A6B52;margin-bottom:10px;line-height:1.5;';
      desc.textContent = '去博主小红书主页置顶笔记找隐藏福利暗号，输入即可离线领取专注币、零食罐与限定小票角标！';
      var input = document.createElement('input');
      input.type = 'text'; input.className = 'text-input';
      input.placeholder = '输入大写或小写暗号';
      input.style.marginBottom = '10px';
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn-primary-sm'; btn.textContent = '立即兑换';
      btn.addEventListener('click', function () {
        var res = Meta.redeemSecretCode(profile, input.value);
        host.showToast(res.message);
        if (res.ok) { input.value = ''; host.persistProfile(); host.updateHudAndDots(); }
      });
      box.appendChild(title); box.appendChild(desc); box.appendChild(input); box.appendChild(btn);
      body.appendChild(box);
    }

    function renderGachaModal(lastResults) {
      var profile = host.getProfile();
      var body = setupModalFrame({ icon: 'wc-gift', text: '桌搭盲盒机' }, null);
      if (!body) return;

      var cost1 = Meta.calcBlindBoxCost(profile.tickets, profile.coins, 1);
      var cost5 = Meta.calcBlindBoxCost(profile.tickets, profile.coins, 5);

      var info = document.createElement('div');
      info.className = 'card-box';
      var l1 = document.createElement('div');
      l1.style.cssText = 'font-weight:800;font-size:14px;margin-bottom:4px;';
      l1.textContent = '盲盒券：' + (profile.tickets || 0) + ' 张 · 专注币：' + (profile.coins || 0) + ' · 星尘：' + (profile.gacha.shards || 0);
      var l2 = document.createElement('div');
      l2.style.cssText = 'font-size:12px;color:#8A6B52;line-height:1.5;';
      var srLeft = Math.max(1, 10 - (profile.gacha.pitySR || 0));
      var ssrLeft = Math.max(1, 30 - (profile.gacha.pitySSR || 0));
      l2.textContent = (!profile.gacha.firstPullDone)
        ? '新手迎新福利：首抽必出高颜值 SR 书桌摆件，立即可摆上书桌！'
        : ('再抽 ' + srLeft + ' 次必出 SR 以上 · 再抽 ' + ssrLeft + ' 次必出 SSR 治愈桌宠');
      info.appendChild(l1); info.appendChild(l2);
      body.appendChild(info);

      var btnRow = document.createElement('div');
      btnRow.style.cssText = 'display:flex;margin-bottom:12px;';
      var b1 = document.createElement('button');
      b1.type = 'button'; b1.className = 'btn-primary-sm'; b1.style.cssText = 'flex:1;margin-right:8px;height:42px;';
      setIconText(b1, cost1.usedTickets > 0 ? 'wc-ticket' : 'wc-coin', cost1.usedTickets > 0 ? '消耗 1 券开盒' : '100 币开 1 个');
      b1.addEventListener('click', function () { host.handlePullBlindBox(1); });

      var b5 = document.createElement('button');
      b5.type = 'button'; b5.className = 'btn-secondary-sm'; b5.style.cssText = 'flex:1;height:42px;';
      setIconText(b5, 'wc-gift', cost5.usedTickets > 0 ? (cost5.usedTickets + '券+' + cost5.needCoins + '币 五连') : '450 币五连开盒');
      b5.addEventListener('click', function () { host.handlePullBlindBox(5); });
      btnRow.appendChild(b1); btnRow.appendChild(b5);
      body.appendChild(btnRow);

      if (lastResults && lastResults.length) {
        var resBox = document.createElement('div');
        resBox.className = 'card-box';
        var rHead = document.createElement('div');
        rHead.style.cssText = 'font-weight:800;font-size:14px;margin-bottom:8px;color:#C95B42;';
        rHead.textContent = '开盒收获';
        resBox.appendChild(rHead);
        var hasSSR = false;
        for (var i = 0; i < lastResults.length; i += 1) {
          var r = lastResults[i];
          if (r.rarity === 'SSR') hasSSR = true;
          var row = document.createElement('div');
          row.style.cssText = 'padding:6px 0;border-bottom:1px dashed #E8D7C2;font-size:13px;';
          var tag = document.createElement('span');
          tag.className = 'tag-rarity rar-' + r.rarity;
          tag.textContent = r.rarity;
          row.appendChild(tag);
          var txt = document.createElement('span');
          txt.textContent = r.item.name + (r.isNew ? '  [NEW · 已收录]' : ('  (重复转化为 +' + r.shardsGained + ' 星尘)'));
          row.appendChild(txt);
          resBox.appendChild(row);
        }
        if (hasSSR) {
          var bragBtn = document.createElement('button');
          bragBtn.type = 'button'; bragBtn.className = 'btn-primary-sm'; bragBtn.style.marginTop = '10px';
          bragBtn.textContent = '晒出欧气打卡照';
          bragBtn.addEventListener('click', function () { host.openPhotoModal('polaroid'); });
          resBox.appendChild(bragBtn);
        }
        if (lastResults[lastResults.length - 1].allCollected) {
          var tip = document.createElement('div');
          tip.style.cssText = 'font-size:12px;color:#8A6B52;margin-top:8px;';
          tip.textContent = '盲盒常驻物品已全部集齐！星尘可前往「桌搭 → 小卖部」兑换限定印章与桌宠零食罐~';
          resBox.appendChild(tip);
        }
        body.appendChild(resBox);
      }
    }

    function renderCheckinModal() {
      var profile = host.getProfile();
      var body = setupModalFrame({ icon: 'wc-calendar', text: '每日学习签到' }, null);
      if (!body) return;
      var st = Meta.getCheckinStatus(profile.checkin, Date.now());

      var head = document.createElement('div');
      head.style.cssText = 'font-size:12px;color:#8A6B52;margin-bottom:10px;';
      head.textContent = '第 ' + st.round + ' 轮 7 日签到 · 当前连签 ' + st.streakDays + ' 天（最高 ' + st.maxStreakDays + ' 天）';
      body.appendChild(head);

      var grid = document.createElement('div');
      grid.className = 'checkin-grid';
      for (var i = 0; i < st.rewards.length; i += 1) {
        var rw = st.rewards[i];
        var done = i < st.claimedCount;
        var isToday = !st.claimedToday && i === st.claimedCount;
        var cell = document.createElement('div');
        cell.className = 'checkin-day' + (rw.day === 7 ? ' day7' : '') + (done ? ' done' : '') + (isToday ? ' today' : '');
        var dLbl = document.createElement('div');
        dLbl.style.cssText = 'font-size:11px;font-weight:800;color:#8A6B52;';
        dLbl.textContent = '第 ' + rw.day + ' 天';
        var rLbl = document.createElement('div');
        rLbl.style.cssText = 'font-size:12px;font-weight:700;margin-top:4px;color:#4B3626;';
        rLbl.textContent = done ? ('✓ ' + rw.label) : rw.label;
        cell.appendChild(dLbl); cell.appendChild(rLbl);
        grid.appendChild(cell);
      }
      body.appendChild(grid);

      var actions = document.createElement('div');
      if (st.canClaimToday) {
        var claimBtn = document.createElement('button');
        claimBtn.type = 'button'; claimBtn.className = 'btn-primary-sm'; claimBtn.style.width = '100%';
        claimBtn.textContent = '领取今日签到奖励';
        claimBtn.addEventListener('click', async function () {
          var res = Meta.claimDailyCheckin(profile.checkin, profile, Date.now());
          if (res.ok) {
            AudioMixer.playCompleteChime();
            await host.persistProfile();
            host.showToast('签到成功！获得 ' + res.reward.label);
            host.updateHudAndDots(); host.renderStageCanvas(); renderCheckinModal();
          } else {
            host.showToast(res.message);
          }
        });
        actions.appendChild(claimBtn);
      } else if (st.canDoubleToday) {
        var curRw = st.rewards[Math.max(0, Math.min(6, st.claimedCount - 1))];
        var dblBtn = document.createElement('button');
        dblBtn.type = 'button'; dblBtn.className = 'btn-primary-sm'; dblBtn.style.width = '100%';
        dblBtn.textContent = (curRw && curRw.pureCoin)
          ? ('分享给同桌，再领 +' + curRw.coins + ' 币双倍奖励')
          : '分享给同桌，额外领 +40 专注币';
        dblBtn.addEventListener('click', function () {
          return runShareRewardFlow(dblBtn, async function (fallbackTip) {
            var res = Meta.claimDoubleByShare(profile.checkin, profile, Date.now());
            host.showToast((res.ok && fallbackTip) ? (fallbackTip + ' ' + res.message) : res.message);
            if (res.ok) { await host.persistProfile(); host.updateHudAndDots(); renderCheckinModal(); }
          });
        });
        actions.appendChild(dblBtn);
      } else {
        var doneTip = document.createElement('div');
        doneTip.style.cssText = 'text-align:center;font-size:12px;color:#6A9B68;font-weight:700;';
        doneTip.textContent = '✓ 今日签到与分享福利已领完，明天见！';
        actions.appendChild(doneTip);
      }

      if (st.canRepairStreak) {
        var repBtn = document.createElement('button');
        repBtn.type = 'button'; repBtn.className = 'btn-secondary-sm'; repBtn.style.cssText = 'width:100%;margin-top:8px;';
        repBtn.textContent = '分享一次恢复断签（3 天内有效，每轮限 1 次）';
        repBtn.addEventListener('click', function () {
          return runShareRewardFlow(repBtn, async function (fallbackTip) {
            var res = Meta.repairStreakByShare(profile.checkin, Date.now());
            host.showToast((res.ok && fallbackTip) ? (fallbackTip + ' ' + res.message) : res.message);
            if (res.ok) { await host.persistProfile(); host.updateHudAndDots(); renderCheckinModal(); }
          });
        });
        actions.appendChild(repBtn);
      }
      body.appendChild(actions);
    }

    function renderCompendiumModal() {
      var profile = host.getProfile();
      var runtime = host.getRuntime();
      var body = setupModalFrame({ icon: 'wc-dex', text: '收集图鉴与成就' }, [
        { key: 'items', label: '图鉴(36)' },
        { key: 'achievements', label: '成就(18)' },
        { key: 'drinks', label: '特调(16)' }
      ], runtime.compTab, function (key) {
        runtime.compTab = key;
        renderCompendiumModal();
      });
      if (!body) return;

      if (runtime.compTab === 'items') {
        var newSet = {};
        var oldNewIds = Array.isArray(profile.compendium.newIds) ? profile.compendium.newIds.slice() : [];
        for (var n = 0; n < oldNewIds.length; n += 1) newSet[oldNewIds[n]] = true;

        var ms = Meta.evaluateCompendiumMilestones(profile.compendium.unlockedIds, profile.compendium.claimedMilestones);
        var chestCard = document.createElement('div');
        chestCard.className = 'card-box';
        var cHead = document.createElement('div');
        cHead.style.cssText = 'font-weight:800;font-size:13px;margin-bottom:6px;';
        cHead.textContent = '图鉴收集宝箱（已收集 ' + profile.compendium.unlockedIds.length + ' / 36）';
        chestCard.appendChild(cHead);
        for (var i = 0; i < ms.length; i += 1) {
          (function (m) {
            var row = document.createElement('div');
            row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:5px 0;border-bottom:1px dashed #EADBC8;font-size:12px;';
            var left = document.createElement('span');
            left.textContent = m.title + '（' + m.owned + '/' + m.total + '）';
            row.appendChild(left);
            if (m.claimable) {
              var b = document.createElement('button');
              b.type = 'button'; b.className = 'btn-primary-sm'; b.textContent = '领 +' + m.coins + '币';
              b.addEventListener('click', async function () {
                var r = Meta.claimCompendiumMilestone(profile, m.id);
                if (r.ok) { await host.persistProfile(); host.maybeEnableCloseRetention(); host.showToast('领取宝箱 +' + r.coins + ' 专注币！'); host.updateHudAndDots(); renderCompendiumModal(); }
              });
              row.appendChild(b);
            } else {
              var st = document.createElement('span');
              st.style.color = m.claimed ? '#6A9B68' : '#9A785B';
              st.textContent = m.claimed ? '✓ 已领取' : ('+' + m.coins + '币');
              row.appendChild(st);
            }
            chestCard.appendChild(row);
          }(ms[i]));
        }
        body.appendChild(chestCard);

        // 4 大分类 36 件图鉴物品展柜（含已解锁详情 / NEW 徽章 / 未解锁剪影与线索）
        var catDefs = [
          { key: 'avatar', label: '角色形象 (8)' },
          { key: 'accessory', label: '可爱饰品 (8)' },
          { key: 'pet', label: '治愈桌宠 (4)' },
          { key: 'deskProp', label: '书桌摆件 (16)' }
        ];
        for (var cIdx = 0; cIdx < catDefs.length; cIdx += 1) {
          var cd = catDefs[cIdx];
          var catTitle = document.createElement('div');
          catTitle.style.cssText = 'font-weight:800;font-size:13px;margin:10px 0 6px 0;color:#5B3E2B;';
          catTitle.textContent = cd.label;
          body.appendChild(catTitle);

          var grid = document.createElement('div');
          grid.className = 'grid-2';
          var catItems = Catalog.ITEMS.filter(function (it) { return it.category === cd.key; });
          for (var ii = 0; ii < catItems.length; ii += 1) {
            var it = catItems[ii];
            var owned = profile.compendium.unlockedIds.indexOf(it.id) >= 0;
            var isNew = !!newSet[it.id];
            var box = document.createElement('div');
            box.className = 'grid-2-item' + (!owned ? ' locked' : '');
            var top = document.createElement('div');
            var tag = document.createElement('span');
            tag.className = 'tag-rarity rar-' + it.rarity;
            tag.textContent = it.rarity;
            top.appendChild(tag);
            var nm = document.createElement('strong');
            nm.textContent = owned ? it.name : '？？？';
            top.appendChild(nm);
            if (isNew) {
              var nb = document.createElement('span');
              nb.style.cssText = 'margin-left:4px;padding:1px 5px;border-radius:6px;background:#E04B3E;color:#FFF;font-size:10px;font-weight:800;';
              nb.textContent = 'NEW';
              top.appendChild(nb);
            }
            box.appendChild(top);
            var desc = document.createElement('div');
            desc.style.cssText = 'font-size:11px;color:#8A6B52;margin-top:4px;';
            desc.textContent = owned
              ? it.desc
              : (it.source === 'checkin_day7' ? '线索：首轮第 7 天签到免费领' : '线索：桌搭盲盒机或星尘兑换获取');
            box.appendChild(desc);
            grid.appendChild(box);
          }
          body.appendChild(grid);
        }

        // 查看图鉴后清空 newIds 消除红点并持久化
        if (oldNewIds.length > 0) {
          profile.compendium.newIds = [];
          host.persistProfile();
          host.updateHudAndDots();
        }
      } else if (runtime.compTab === 'achievements') {
        var achs = Meta.evaluateAchievements(profile);
        for (var j = 0; j < achs.length; j += 1) {
          (function (a) {
            var card = document.createElement('div');
            card.className = 'card-box';
            card.style.cssText = 'display:flex;align-items:center;justify-content:space-between;';
            var info = document.createElement('div');
            var tEl = document.createElement('div');
            tEl.style.cssText = 'font-weight:800;font-size:13px;';
            tEl.textContent = (a.hidden && !a.reached ? '隐藏成就' : a.title);
            var dEl = document.createElement('div');
            dEl.style.cssText = 'font-size:11px;color:#8A6B52;margin-top:3px;';
            dEl.textContent = (a.hidden && !a.reached ? '在特殊时刻或耐心互动中触发' : (a.desc + '（' + a.current + '/' + a.target + '）'));
            info.appendChild(tEl); info.appendChild(dEl);
            card.appendChild(info);
            if (a.claimable) {
              var cb = document.createElement('button');
              cb.type = 'button'; cb.className = 'btn-primary-sm'; cb.textContent = '领 +' + a.coins + '币';
              cb.addEventListener('click', async function () {
                var r = Meta.claimAchievement(profile, a.id);
                if (r.ok) { await host.persistProfile(); host.showToast('成就达成 +' + r.coins + ' 专注币！'); host.updateHudAndDots(); renderCompendiumModal(); }
              });
              card.appendChild(cb);
            } else {
              var lbl = document.createElement('span');
              lbl.style.cssText = 'font-size:12px;font-weight:700;color:' + (a.claimed ? '#6A9B68' : '#9A785B') + ';';
              lbl.textContent = a.claimed ? '✓ 已领' : (!a.prereqSatisfied && a.reached ? '需先领前置' : ('+' + a.coins + '币'));
              card.appendChild(lbl);
            }
            body.appendChild(card);
          }(achs[j]));
        }
      } else {
        var unlocked = profile.compendium.unlockedDrinks || [];
        var hdr = document.createElement('div');
        hdr.style.cssText = 'font-size:12px;color:#8A6B52;margin-bottom:8px;';
        hdr.textContent = '每次专注满 25 分钟免费摇一杯课间特调（已品鉴 ' + unlocked.length + '/16 款，凌晨 00:00~04:00 必出隐藏款）';
        body.appendChild(hdr);
        var dg = document.createElement('div');
        dg.className = 'grid-2';
        for (var k = 0; k < Catalog.BREAK_DRINKS.length; k += 1) {
          var dr = Catalog.BREAK_DRINKS[k];
          var has = unlocked.indexOf(k) >= 0;
          var itemBox = document.createElement('div');
          itemBox.className = 'grid-2-item' + (!has ? ' locked' : '');
          var nm = document.createElement('div'); nm.style.fontWeight = '700';
          nm.textContent = has ? dr.name : (dr.isHidden ? '深夜隐藏款' : '未解锁特调');
          var nt = document.createElement('div'); nt.style.cssText = 'font-size:11px;color:#8A6B52;margin-top:4px;';
          nt.textContent = has ? dr.note : '专注满 25 分钟课间摇杯解锁';
          itemBox.appendChild(nm); itemBox.appendChild(nt);
          dg.appendChild(itemBox);
        }
        body.appendChild(dg);
      }
    }

    function renderStudyLeaderboard(res, isLoading) {
      var profile = host.getProfile();
      var runtime = host.getRuntime();
      var body = setupModalFrame({ icon: 'wc-trophy', text: '学霸时长榜' }, [
        { key: 'day', label: '今日学霸' },
        { key: 'week', label: '本周巅峰' },
        { key: 'all', label: '历史巅峰' }
      ], runtime.rankPeriod, function (key) {
        host.loadStudyLeaderboard(key);
      });
      if (!body) return;

      var tier = Meta.resolveStudyTier(profile.focus.totalMinutes);
      var tierCard = document.createElement('div');
      tierCard.className = 'card-box';
      var t1 = document.createElement('div');
      t1.style.cssText = 'font-weight:800;font-size:15px;color:' + tier.color + ';';
      setIconText(t1, 'wc-trophy', '当前段位：' + tier.name + '（累计 ' + (profile.focus.totalMinutes || 0) + ' 分钟）');
      var t2 = document.createElement('div');
      t2.style.cssText = 'font-size:12px;color:#8A6B52;margin-top:4px;';
      t2.textContent = tier.comment + ' · ' + (tier.nextName ? ('距「' + tier.nextName + '」仅差 ' + tier.nextTierDiff + ' 分钟') : '已登顶图书馆传说！');
      tierCard.appendChild(t1); tierCard.appendChild(t2);
      body.appendChild(tierCard);

      if (isLoading) {
        var loadingBox = document.createElement('div');
        loadingBox.className = 'card-box';
        loadingBox.textContent = '正在加载实时学霸榜...';
        body.appendChild(loadingBox);
        return;
      }

      var listBox = document.createElement('div');
      listBox.className = 'card-box';
      if (!res || !res.ok) {
        listBox.textContent = '当前环境暂未开放实时榜 · 你的专注时长已超越约 ' + tier.localBeatPercent + '% 的同桌！';
        body.appendChild(listBox);
        return;
      }

      var myRankCard = document.createElement('div');
      myRankCard.className = 'card-box';
      var mr = res.myRank;
      var myScore = (mr && typeof mr.score === 'number') ? mr.score : (profile.focus.todayRankMinutesBj || 0);
      if (mr && mr.status === 'EXACT' && mr.rank) {
        myRankCard.textContent = '我的排名：第 ' + mr.rank + ' 名 · ' + myScore + ' 分钟';
      } else {
        myRankCard.textContent = '我的当日有效专注：' + myScore + ' 分钟 · 生涯已超越约 ' + tier.localBeatPercent + '% 同桌';
      }
      body.appendChild(myRankCard);
      var list = res.list || [];
      if (!list.length) {
        listBox.textContent = '今日学霸榜虚位以待，完成一次专注马上登顶！';
      } else {
        for (var i = 0; i < Math.min(20, list.length); i += 1) {
          var row = document.createElement('div');
          row.style.cssText = 'display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px dashed #EADBC8;font-size:13px;';
          var left = document.createElement('span'); left.textContent = '#' + (i + 1) + '  ' + (list[i].nickname || '匿名学霸');
          var right = document.createElement('strong'); right.textContent = (list[i].score || 0) + ' 分钟';
          row.appendChild(left); row.appendChild(right);
          listBox.appendChild(row);
        }
      }
      body.appendChild(listBox);
    }

    function renderRoomModal() {
      var profile = host.getProfile();
      var runtime = host.getRuntime();
      var body = setupModalFrame({ icon: 'wc-home', text: '切换自习室与同桌码' }, null);
      if (!body) return;

      var bGrid = document.createElement('div');
      bGrid.className = 'grid-2';
      for (var i = 0; i < Catalog.BUILDINGS.length; i += 1) {
        (function (b) {
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'grid-2-item' + (profile.room.board === b.board ? ' equipped' : '');
          var nm = document.createElement('div'); nm.style.fontWeight = '800'; nm.textContent = b.prefix + '号楼 · ' + b.shortName;
          var ds = document.createElement('div'); ds.style.cssText = 'font-size:11px;color:#8A6B52;margin-top:4px;';
          ds.textContent = '房号 ' + b.prefix + '01~' + b.prefix + '08';
          btn.appendChild(nm); btn.appendChild(ds);
          btn.addEventListener('click', async function () {
            host.closeAllModals();
            var r = await host.allocateAndEnterRoom(b.board);
            if (r && r.mode === 'overflow_ai') {
              host.showToast('当前楼层较满，已为你安排安静自习间 ' + r.roomNo + ' 房~');
            } else if (r && r.roomNo) {
              host.showToast('已切换至 ' + b.name + '（' + r.roomNo + ' 房）');
            }
          });
          bGrid.appendChild(btn);
        }(Catalog.BUILDINGS[i]));
      }
      body.appendChild(bGrid);

      var joinCard = document.createElement('div');
      joinCard.className = 'card-box'; joinCard.style.marginTop = '10px';
      var jTitle = document.createElement('div'); jTitle.style.cssText = 'font-weight:800;font-size:13px;margin-bottom:6px;';
      jTitle.textContent = '输入 3 位房号（101~408 / 501~599）或 6 位同桌码';
      var input = document.createElement('input');
      input.type = 'text'; input.className = 'text-input'; input.placeholder = '例如 205 或 6 位同桌码'; input.style.marginBottom = '8px';
      var goBtn = document.createElement('button');
      goBtn.type = 'button'; goBtn.className = 'btn-primary-sm'; goBtn.textContent = '立即入座';
      goBtn.addEventListener('click', async function () {
        var resolved = RoomSync.resolveRoomOrInviteInput(input.value);
        if (!resolved) {
          host.showToast('房号或 6 位同桌码格式不正确，请检查后再试~');
          return;
        }
        host.closeAllModals();
        if (resolved.type === 'room') {
          if (resolved.room.mode === 'overflow_ai') {
            host.enterOverflowAiRoom(resolved.room.roomNo);
            host.persistProfile();
            host.showToast('已进入云端静音自习间 ' + resolved.room.roomNo + ' 房');
          } else {
            var rRoom = await host.allocateAndEnterRoom(resolved.room.board, resolved.room.subRoom);
            if (rRoom && rRoom.mode === 'overflow_ai') {
              host.showToast('当前楼层较满，已为你安排安静自习间 ' + rRoom.roomNo + ' 房~');
            } else if (rRoom && rRoom.roomNo && !rRoom.requestedFull) {
              host.showToast('已进入云端自习间 ' + rRoom.roomNo + ' 房');
            }
          }
        } else {
          var buddy = resolved.buddy;
          profile.growth.invitedBuddy = buddy;
          runtime.invitedBuddy = buddy;
          profile.desk.weather = buddy.weather;
          host.persistProfile();
          var rBuddy = await host.allocateAndEnterRoom(buddy.board, buddy.subRoom);
          if (rBuddy && rBuddy.mode === 'overflow_ai') {
            host.showToast('已锁定好友专属同桌位（当前楼层较满，已安排至 ' + rBuddy.roomNo + ' 房）！');
          } else {
            host.showToast('已锁定好友专属同桌位（' + ((rBuddy && rBuddy.roomNo) || buddy.roomNo) + '房）！');
          }
        }
      });
      joinCard.appendChild(jTitle); joinCard.appendChild(input); joinCard.appendChild(goBtn);
      body.appendChild(joinCard);

      var myCode = RoomSync.encodeBuddyInviteCode({
        board: profile.room.board,
        lastPublicBoard: profile.room.lastPublicBoard || 1,
        subRoom: profile.room.subRoom || 0,
        avatarId: profile.avatar.avatarId,
        accId: profile.avatar.accId,
        petId: profile.avatar.petId,
        weather: profile.desk.weather,
        seed: RoomSync.fnv1a32(profile.desk.flagText || 'study') % 512
      });
      var codeCard = document.createElement('div');
      codeCard.className = 'card-box';
      var c1 = document.createElement('div'); c1.style.cssText = 'font-size:12px;color:#8A6B52;margin-bottom:4px;';
      c1.textContent = '我的专属 6 位同桌码（长按下方选中复制发给研友/闺蜜）：';
      var c2 = document.createElement('div'); c2.className = 'selectable-text';
      c2.style.cssText = 'font-size:24px;font-weight:800;letter-spacing:4px;color:#C95B42;text-align:center;padding:8px;background:#FFF5EE;border-radius:10px;';
      c2.textContent = myCode;
      codeCard.appendChild(c1); codeCard.appendChild(c2);
      if (runtime.invitedBuddy) {
        var clrBtn = document.createElement('button');
        clrBtn.type = 'button'; clrBtn.className = 'btn-secondary-sm'; clrBtn.style.cssText = 'width:100%;margin-top:8px;';
        clrBtn.textContent = '解除当前 0 号专属同桌位';
        clrBtn.addEventListener('click', function () {
          host.clearInvitedBuddy();
          renderRoomModal();
          host.showToast('已解除专属同桌绑定');
        });
        codeCard.appendChild(clrBtn);
      }
      body.appendChild(codeCard);
    }

    function renderAudioModal() {
      var profile = host.getProfile();
      var body = setupModalFrame({ icon: 'wc-sound', text: '治愈轻音乐与白噪音' }, null);
      if (!body) return;

      var typeRow = document.createElement('div');
      typeRow.style.cssText = 'display:flex;margin-bottom:14px;';
      var mkBtn = function (type, label) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = profile.settings.musicType === type ? 'btn-primary-sm' : 'btn-secondary-sm';
        b.style.cssText = 'flex:1;margin-right:6px;';
        b.textContent = label;
        b.addEventListener('click', function () {
          profile.settings.musicType = type;
          AudioMixer.unlockAndApply(profile.settings);
          host.persistProfile();
          renderAudioModal();
        });
        return b;
      };
      typeRow.appendChild(mkBtn('lofi', 'Lo-Fi 暖调电钢'));
      typeRow.appendChild(mkBtn('musicbox', '雨夜八音盒'));
      body.appendChild(typeRow);

      var tracks = [
        { key: 'music', label: '轻音乐' },
        { key: 'rain', label: '窗外细雨' },
        { key: 'page', label: '翻书写字' },
        { key: 'fire', label: '温暖壁炉' },
        { key: 'clock', label: '轻柔钟表' }
      ];
      for (var i = 0; i < tracks.length; i += 1) {
        (function (tr) {
          var row = document.createElement('div'); row.className = 'slider-row';
          var lbl = document.createElement('span'); lbl.className = 'slider-label'; lbl.textContent = tr.label;
          var inp = document.createElement('input');
          inp.type = 'range'; inp.min = '0'; inp.max = '100';
          inp.value = String(Math.round((profile.settings.volumes[tr.key] || 0) * 100));
          inp.className = 'slider-input';
          var val = document.createElement('span'); val.className = 'slider-val'; val.textContent = inp.value + '%';
          inp.addEventListener('input', function () {
            profile.settings.volumes[tr.key] = Number(inp.value) / 100;
            val.textContent = inp.value + '%';
            AudioMixer.unlockAndApply(profile.settings);
          });
          inp.addEventListener('change', function () { host.persistProfile(); });
          row.appendChild(lbl); row.appendChild(inp); row.appendChild(val);
          body.appendChild(row);
        }(tracks[i]));
      }

      var hapticBtn = document.createElement('button');
      hapticBtn.type = 'button'; hapticBtn.className = 'btn-secondary-sm'; hapticBtn.style.width = '100%';
      hapticBtn.textContent = profile.settings.haptic ? '触感震动：开启' : '触感震动：关闭';
      hapticBtn.addEventListener('click', function () {
        profile.settings.haptic = !profile.settings.haptic;
        AudioMixer.applyVolumes(profile.settings);
        host.persistProfile();
        renderAudioModal();
      });
      body.appendChild(hapticBtn);
    }

    function renderPhotoModal() {
      var profile = host.getProfile();
      var runtime = host.getRuntime();
      var body = setupModalFrame({ icon: 'wc-camera', text: '今日自习打卡出片' }, [
        { key: 'polaroid', icon: 'wc-camera', label: '治愈拍立得' },
        { key: 'receipt', icon: 'wc-receipt', label: '热敏纸小票' }
      ], runtime.photoStyle, function (key) {
        runtime.photoStyle = key;
        renderPhotoModal();
      });
      if (!body) return;

      var snap = host.buildPosterSnapshot();
      var dataUrl = runtime.photoStyle === 'receipt'
        ? Renderer.generateStudyReceiptDataUrl(snap)
        : Renderer.generateStudyPolaroidDataUrl(snap);
      runtime.lastPhotoDataUrl = dataUrl;

      if (dataUrl) {
        var img = document.createElement('img');
        img.className = 'photo-preview-img';
        img.alt = '3:4 自习打卡照';
        img.src = dataUrl;
        body.appendChild(img);
      }

      var row = document.createElement('div');
      row.className = 'action-4-row';
      var mkAct = function (iconName, text, cls, handler) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'action-4-btn' + (cls ? (' ' + cls) : '');
        var ic = document.createElement('span'); ic.setAttribute('data-icon', iconName); ic.setAttribute('data-icon-size', '16');
        var tx = document.createElement('span'); tx.textContent = text;
        b.appendChild(ic); b.appendChild(tx);
        b.addEventListener('click', handler);
        return b;
      };

      row.appendChild(mkAct('save', '保存相册', '', async function () {
        if (!host.Bridge) return host.showToast('请在小红书 App 内保存到相册');
        var r = await host.Bridge.saveImageToAlbum(runtime.lastPhotoDataUrl);
        host.showToast(r.ok ? '已保存学习打卡照到相册~' : '保存失败，请检查相册权限');
        if (r.ok && typeof host.recordPhotoOrNoteAction === 'function') host.recordPhotoOrNoteAction();
      }));

      row.appendChild(mkAct('share', '分享给同桌', '', async function () {
        if (!host.Bridge) return host.showToast('请在小红书 App 内分享');
        var r = await host.Bridge.shareMiniToolCard();
        host.showToast(r.message);
        if (r.ok && typeof host.recordPhotoOrNoteAction === 'function') host.recordPhotoOrNoteAction();
      }));

      row.appendChild(mkAct('note', '一键发笔记', 'highlight', async function () {
        if (!host.Bridge) return host.showToast('请在小红书 App 内一键发笔记');
        var tpls = Catalog.NOTE_TEMPLATES;
        var tpl = tpls[Math.floor(Math.random() * tpls.length)];
        var note = Meta.formatNoteFromTemplate(tpl, {
          min: snap.sessionMin, todayMin: snap.todayMin, roomNo: snap.roomNo,
          flag: snap.flagText, code: snap.inviteCode, tier: snap.tierName, streak: snap.streakDays
        });
        var r = await host.Bridge.postResultNote({ title: note.title, content: note.content, imageDataUrl: runtime.lastPhotoDataUrl });
        host.showToast(r.message);
        if (r.ok) {
          profile.growth.notesPostedCount = (profile.growth.notesPostedCount || 0) + 1;
          if (typeof host.recordPhotoOrNoteAction === 'function') host.recordPhotoOrNoteAction();
          else host.persistProfile();
        }
      }));

      if (runtime.canUseComment) {
        row.appendChild(mkAct('comment', '评论区招搭子', '', function () {
          host.handlePostBuddySnapshot(snap.sessionMin, '坐我旁边一起专心学习吧！');
        }));
      } else {
        row.appendChild(mkAct('retry', '继续学习', '', function () {
          host.closeAllModals();
          host.setUiMode('LOBBY');
        }));
      }
      body.appendChild(row);
      if (Icons) Icons.hydrate(row);
    }

    function renderBreakModal() {
      var profile = host.getProfile();
      var runtime = host.getRuntime();
      var st = runtime.lastSettlement || { validMin: 25, totalCoins: 50, tomatoes: 1 };
      var titleText = st.validMin >= 25 ? '本轮专注完成！课间休息一下' : '本轮专注完成！稳稳前进了一步';
      var body = setupModalFrame({ icon: st.validMin >= 25 ? 'wc-tomato' : 'wc-star', text: titleText }, null);
      if (!body) return;

      var tier = Meta.resolveStudyTier(profile.focus.totalMinutes);

      var summary = document.createElement('div');
      summary.className = 'card-box';
      var s1 = document.createElement('div');
      s1.style.cssText = 'font-size:18px;font-weight:800;color:#C95B42;margin-bottom:4px;';
      setIconText(s1, 'wc-tomato', '专注 ' + st.validMin + ' 分钟 · 获赠 +' + (st.totalCoins || st.coins || 0) + ' 专注币');
      var s2 = document.createElement('div');
      s2.style.cssText = 'font-size:12px;color:#8A6B52;';
      s2.textContent = tier.nextName
        ? ('当前段位「' + tier.name + '」，距「' + tier.nextName + '」仅差 ' + tier.nextTierDiff + ' 分钟！')
        : ('已达成最高段位「' + tier.name + '」！');
      summary.appendChild(s1); summary.appendChild(s2);
      if (runtime.uiMode === 'BREAK_5M') {
        var cdLine = document.createElement('div');
        cdLine.id = 'breakCountdownText';
        cdLine.style.cssText = 'font-size:12px;color:#5E8E5C;font-weight:700;margin-top:6px;display:flex;align-items:center;';
        var cdIcon = document.createElement('span');
        cdIcon.className = 'wc-icon wc-icon-sm wc-tea';
        cdIcon.style.marginRight = '5px';
        var cdLabel = document.createElement('span');
        cdLabel.textContent = '课间休息倒计时：';
        var cdVal = document.createElement('span');
        cdVal.id = 'breakCountdownVal';
        var remainSec = typeof runtime.breakRemainSec === 'number' ? runtime.breakRemainSec : 300;
        cdVal.textContent = FocusEngine.formatDurationMMSS(remainSec * 1000);
        var cdSuffix = document.createElement('span');
        cdSuffix.textContent = '（可随时跳过）';
        cdLine.appendChild(cdIcon);
        cdLine.appendChild(cdLabel);
        cdLine.appendChild(cdVal);
        cdLine.appendChild(cdSuffix);
        summary.appendChild(cdLine);
      }
      body.appendChild(summary);

      if (st.validMin >= 25) {
        var drinkBox = document.createElement('div');
        drinkBox.className = 'card-box';
        if (!runtime.lastBreakDrink) {
          var shakeBtn = document.createElement('button');
          shakeBtn.type = 'button'; shakeBtn.className = 'btn-primary-sm'; shakeBtn.style.width = '100%';
          setIconText(shakeBtn, 'wc-tea', '免费摇一杯课间特调');
          var shakingDrink = false;
          shakeBtn.addEventListener('click', async function () {
            if (shakingDrink || runtime.lastBreakDrink) return;
            shakingDrink = true;
            shakeBtn.disabled = true;
            try {
              AudioMixer.playShakeDrink();
              AudioMixer.triggerHaptic('medium');
              runtime.lastBreakDrink = Meta.shakeBreakDrink(profile.compendium.unlockedDrinks, Date.now());
              profile.achievements.counters.drinksBrewed = (profile.achievements.counters.drinksBrewed || 0) + 1;
              Meta.evaluateAchievements(profile);
              await host.persistProfile();
              host.updateHudAndDots();
              renderBreakModal();
            } finally {
              shakingDrink = false;
            }
          });
          drinkBox.appendChild(shakeBtn);
        } else {
          var dr = runtime.lastBreakDrink;
          var dt = document.createElement('div'); dt.style.cssText = 'font-weight:800;font-size:14px;color:#5B3E2B;';
          setIconText(dt, 'wc-tea', '今日特调：' + dr.drinkName + (dr.isNew ? ' [NEW · 已收录小册]' : ''));
          var dn = document.createElement('div'); dn.style.cssText = 'font-size:12px;color:#8A6B52;margin-top:4px;';
          dn.textContent = dr.drink.note;
          drinkBox.appendChild(dt); drinkBox.appendChild(dn);
        }
        body.appendChild(drinkBox);
      }

      var btns = document.createElement('div');
      btns.className = 'action-4-row';
      var mkB = function (iconCls, txt, hl, fn) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'action-4-btn' + (hl ? ' highlight' : '');
        setIconText(b, iconCls, txt);
        b.addEventListener('click', fn);
        return b;
      };
      btns.appendChild(mkB('wc-camera', '拍打卡照/小票', true, function () { host.openPhotoModal('polaroid'); }));
      btns.appendChild(mkB('wc-tomato', '开始下一颗番茄', false, function () { host.closeAllModals(true); host.startFocusSessionFlow('pomodoro', 25); }));
      if (runtime.canUseComment) {
        btns.appendChild(mkB('wc-star', '评论区招搭子', false, function () { host.handlePostBuddySnapshot(st.validMin, '来坐我旁边一起专注吧！'); }));
      }
      btns.appendChild(mkB('wc-gift', '去开盲盒', false, function () { host.openGachaModal(); }));
      var homeBtn = mkB('wc-home', '回到大厅', false, function () {
        host.closeAllModals();
      });
      if (runtime.canUseComment) {
        homeBtn.style.width = 'calc(100% - 8px)';
      }
      btns.appendChild(homeBtn);
      body.appendChild(btns);
    }

    function renderFlagModal() {
      var profile = host.getProfile();
      var body = setupModalFrame({ icon: 'wc-calendar', text: '学习 Flag 与目标倒数牌' }, null);
      if (!body) return;

      var c1 = document.createElement('div'); c1.className = 'card-box';
      var l1 = document.createElement('div'); l1.style.cssText = 'font-weight:800;font-size:13px;margin-bottom:6px;';
      l1.textContent = '我的今日学习 Flag（同步印在打卡照与便利贴墙）';
      var flagInput = document.createElement('input');
      flagInput.type = 'text'; flagInput.className = 'text-input'; flagInput.maxLength = 24;
      flagInput.value = profile.desk.flagText || '';
      c1.appendChild(l1); c1.appendChild(flagInput);
      body.appendChild(c1);

      var c2 = document.createElement('div'); c2.className = 'card-box';
      var l2 = document.createElement('div'); l2.style.cssText = 'font-weight:800;font-size:13px;margin-bottom:6px;';
      l2.textContent = '目标倒数翻页立牌（最多 8 字，如「考研初试」）';
      var cdTitle = document.createElement('input');
      cdTitle.type = 'text'; cdTitle.className = 'text-input'; cdTitle.maxLength = 8;
      cdTitle.placeholder = '输入考试或目标名（最多8字）';
      cdTitle.value = (profile.desk.countdown && profile.desk.countdown.title) || '';
      cdTitle.style.marginBottom = '8px';
      var cdDate = document.createElement('input');
      cdDate.type = 'date'; cdDate.className = 'text-input';
      cdDate.value = (profile.desk.countdown && profile.desk.countdown.targetDate) || '';
      c2.appendChild(l2); c2.appendChild(cdTitle); c2.appendChild(cdDate);
      body.appendChild(c2);

      var saveBtn = document.createElement('button');
      saveBtn.type = 'button'; saveBtn.className = 'btn-primary-sm'; saveBtn.style.width = '100%';
      saveBtn.textContent = '保存并贴上书桌';
      saveBtn.addEventListener('click', async function () {
        var f = String(flagInput.value || '').trim().slice(0, 24);
        if (f) profile.desk.flagText = f;
        profile.desk.countdown = {
          title: String(cdTitle.value || '').trim().slice(0, 8),
          targetDate: String(cdDate.value || '').trim()
        };
        await host.persistProfile();
        host.renderStageCanvas();
        host.closeAllModals();
        host.showToast('书桌 Flag 与倒数立牌已更新！');
      });
      body.appendChild(saveBtn);
    }

    function renderStickyModal() {
      var profile = host.getProfile();
      var body = setupModalFrame({ icon: 'wc-calendar', text: '今日自习室便利贴墙' }, null);
      if (!body) return;
      var bj = RoomSync.getBeijingParts(Date.now());
      var notes = RoomSync.getDailyStickyNotes(bj.dateKey, profile.desk.flagText);
      for (var i = 0; i < notes.length; i += 1) {
        var n = notes[i];
        var card = document.createElement('div');
        card.className = 'sticky-card' + (n.isMine ? ' mine' : '');
        card.textContent = (n.isMine ? '我的 Flag：' : '') + n.text;
        body.appendChild(card);
      }
    }

    return {
      renderDeskModal: renderDeskModal,
      renderGachaModal: renderGachaModal,
      renderCheckinModal: renderCheckinModal,
      renderCompendiumModal: renderCompendiumModal,
      renderStudyLeaderboard: renderStudyLeaderboard,
      renderRoomModal: renderRoomModal,
      renderAudioModal: renderAudioModal,
      renderPhotoModal: renderPhotoModal,
      renderBreakModal: renderBreakModal,
      renderFlagModal: renderFlagModal,
      renderStickyModal: renderStickyModal
    };
  }

  global.StudyUiPanels = { create: createPanels };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.StudyUiPanels;
  }
}(typeof window !== 'undefined' ? window : globalThis));
