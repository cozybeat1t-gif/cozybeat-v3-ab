// Shared auth + automatic GA4 / GTM / Hub tracking preservation for web-edited landing pages
export const GA4_ID = "G-M5NJC0P4W8";
export const GTM_ID = "GTM-MKG49CLL";
export const HUB_EVENTS_ENDPOINT = "https://cozybeat-team1-hub.vercel.app/api/events";
export const EDIT_COOKIE = "v3ab_edit";

const SECTION_LABELS = {
  s01: "01_배송배너",
  s02: "02_첫화면_히어로",
  s03: "03_리얼리뷰",
  ctaReview: "CTA1_리뷰직후",
  s04: "04_한눈에보기",
  s05: "05_연결환기",
  s06: "06_EMS원리비교",
  s07: "07_실제느낌후기",
  s08: "08_코지비트와의하루",
  s09: "09_추천대상캐러셀",
  ctaRec: "CTA2_추천대상직후",
  s10: "10_1분퀵사용가이드",
  s11: "11_색상라인업",
  s12: "12_POINT01_06",
  s13: "13_부위별붙이는법",
  ctaPoint: "CTA3_장점직후",
  s14: "14_겔패드비용비교",
  s15: "15_하이드로겔소재",
  s16: "16_KTR피부자극시험",
  s17: "17_기본형vs미니비교",
  s18: "18_구성품컬러",
  s20: "20_제품사양",
  s21: "21_기본구성품실사",
  s22: "22_충전주의안내",
  s23: "23_충전안내하단",
  s24: "24_자주묻는질문QnA",
  s25: "25_보관과휴대",
  s26: "26_제품사이즈",
  s27: "27_안전인증_AS안내",
  s28: "28_공지_반품안내",
  s29: "29_상세주의사항_교환반품"
};

export async function tokenFor(pw) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("v3ab-edit-v1:" + pw));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");
}

export async function isEditAllowed(req) {
  const pw = process.env.EDIT_PASSWORD || "";
  if (!pw) return false;
  const expected = await tokenFor(pw);
  const keyHeader = req.headers["x-edit-key"];
  if (keyHeader && (await tokenFor(String(keyHeader))) === expected) return true;
  const cookieHeader = String(req.headers.cookie || "");
  const m = cookieHeader.match(new RegExp("(?:^|;\\s*)" + EDIT_COOKIE + "=([a-f0-9]{64})"));
  return Boolean(m) && m[1] === expected;
}

function buildHeadSnippet(variantKey, variantLabel) {
  return `
<!-- [T1_AB_HEAD_START] -->
<script>
window.AB_CONFIG = {
  GA4_ID: "${GA4_ID}",
  GTM_ID: "${GTM_ID}",
  HUB_EVENTS_ENDPOINT: "${HUB_EVENTS_ENDPOINT}",
  VARIANT: "${variantKey}",
  VARIANT_LABEL: "${variantLabel}"
};
window.dataLayer = window.dataLayer || [];
window.dataLayer.push({
  ab_variant: "${variantKey}",
  ab_variant_label: "${variantLabel}"
});
function gtag(){dataLayer.push(arguments);}
gtag("js", new Date());
gtag("config", "${GA4_ID}", {
  send_page_view: true,
  ab_variant: "${variantKey}",
  ab_variant_label: "${variantLabel}"
});
</script>
<script async src="https://www.googletagmanager.com/gtag/js?id=${GA4_ID}"></script>
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');</script>
<!-- [T1_AB_HEAD_END] -->
`;
}

function buildBodyTopSnippet() {
  return `<!-- [T1_AB_BODYTOP_START] --><noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${GTM_ID}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript><!-- [T1_AB_BODYTOP_END] -->`;
}

function buildBodyEndSnippet() {
  return `
<!-- [T1_AB_BODYEND_START] -->
<script>
(function () {
  var cfg = window.AB_CONFIG || { VARIANT: "unknown", VARIANT_LABEL: "unknown", HUB_EVENTS_ENDPOINT: "${HUB_EVENTS_ENDPOINT}" };
  var params = new URLSearchParams(location.search);
  if (params.get("_editor") === "1") return;
  var isDebug = params.get("debug") === "1";
  var utm = {
    utm_source: params.get("utm_source") || "(direct)",
    utm_medium: params.get("utm_medium") || "(none)",
    utm_campaign: params.get("utm_campaign") || "w4_ab_round1",
    utm_content: params.get("utm_content") || cfg.VARIANT
  };
  var startedAt = Date.now();
  var maxScrollPct = 0;
  var engaged10sFired = false;
  var uniqueCtaFired = false;
  var sectionLabels = ${JSON.stringify(SECTION_LABELS)};

  function randId(prefix) {
    return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }
  var visitorId = "";
  var sessionId = "";
  try {
    visitorId = localStorage.getItem("cb_t1_vid") || "";
    if (!visitorId) { visitorId = randId("v"); localStorage.setItem("cb_t1_vid", visitorId); }
  } catch (e) { visitorId = randId("v"); }
  try {
    sessionId = sessionStorage.getItem("cb_t1_sid_" + cfg.VARIANT) || "";
    if (!sessionId) { sessionId = randId("s"); sessionStorage.setItem("cb_t1_sid_" + cfg.VARIANT, sessionId); }
  } catch (e) { sessionId = randId("s"); }

  var hubQueue = [];
  var hubTimer = null;
  function flushHubQueue(useBeacon) {
    if (hubTimer) { clearTimeout(hubTimer); hubTimer = null; }
    if (!hubQueue.length || !cfg.HUB_EVENTS_ENDPOINT) return;
    var batch = hubQueue.splice(0, hubQueue.length);
    var bodyStr = JSON.stringify({ batch: batch });
    if (useBeacon && navigator.sendBeacon) {
      try {
        var ok = navigator.sendBeacon(cfg.HUB_EVENTS_ENDPOINT, new Blob([bodyStr], { type: "text/plain;charset=UTF-8" }));
        if (ok) return;
      } catch (e) {}
    }
    try {
      fetch(cfg.HUB_EVENTS_ENDPOINT, {
        method: "POST",
        mode: "cors",
        keepalive: true,
        headers: { "Content-Type": "text/plain;charset=UTF-8" },
        body: bodyStr
      }).catch(function () {});
    } catch (e) {}
  }

  var seq = 0;
  function track(eventName, extra, immediate) {
    seq += 1;
    var payload = Object.assign({
      ab_variant: cfg.VARIANT,
      ab_variant_label: cfg.VARIANT_LABEL,
      utm_source: utm.utm_source,
      utm_medium: utm.utm_medium,
      utm_campaign: utm.utm_campaign,
      utm_content: utm.utm_content,
      elapsed_sec: Math.round((Date.now() - startedAt) / 1000)
    }, extra || {});

    if (typeof window.gtag === "function") window.gtag("event", eventName, payload);
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(Object.assign({ event: eventName }, payload));

    hubQueue.push(Object.assign({
      eid: sessionId + "_" + seq + "_" + eventName,
      ts: new Date().toISOString(),
      event: eventName,
      session_id: sessionId,
      visitor_id: visitorId,
      is_debug: isDebug
    }, payload));

    if (immediate) {
      flushHubQueue(eventName === "bounce_under_10s" || eventName === "page_exit_stay" || eventName === "cta_click");
    } else if (!hubTimer) {
      hubTimer = setTimeout(function () { flushHubQueue(false); }, 1200);
    }
  }

  track("ab_page_view", { page_title: document.title }, true);

  setTimeout(function () {
    if (document.visibilityState !== "hidden") {
      engaged10sFired = true;
      track("engaged_10s", { engaged: true }, true);
    }
  }, 10000);

  var firedDepths = {};
  function checkScroll() {
    var docEl = document.documentElement;
    var scrollTop = window.pageYOffset || docEl.scrollTop || 0;
    var maxScrollable = Math.max(1, (docEl.scrollHeight || document.body.scrollHeight) - window.innerHeight);
    var pct = Math.min(100, Math.round((scrollTop / maxScrollable) * 100));
    if (pct > maxScrollPct) maxScrollPct = pct;
    [25, 30, 40, 50, 70, 80, 90, 100].forEach(function (milestone) {
      if (pct >= milestone && !firedDepths[milestone]) {
        firedDepths[milestone] = true;
        track("scroll_depth", { percent_scrolled: milestone }, milestone === 40);
      }
    });
  }
  window.addEventListener("scroll", checkScroll, { passive: true });

  if ("IntersectionObserver" in window) {
    var seenSections = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var id = entry.target.id;
        if (!id || seenSections[id]) return;
        seenSections[id] = true;
        track("section_view", { section_id: id, section_name: sectionLabels[id] || id }, false);
      });
    }, { threshold: 0.25 });
    document.querySelectorAll(".sec[id]").forEach(function (el) { io.observe(el); });
  }

  document.addEventListener("click", function (e) {
    var cta = e.target.closest && e.target.closest("a[data-cta]");
    if (cta) {
      var ctaId = cta.getAttribute("data-cta") || "unknown_cta";
      var href = cta.getAttribute("href") || "";
      var productType = ctaId.indexOf("mini") !== -1 ? "mini" : (ctaId.indexOf("gelpad") !== -1 ? "gelpad" : "basic");
      var common = {
        transport_type: "beacon",
        cta_id: ctaId,
        cta_text: (cta.textContent || cta.getAttribute("aria-label") || "").replace(/\\s+/g, " ").trim().slice(0, 50),
        target_product: productType,
        destination_url: href
      };
      track("cta_click", common, true);
      if (!uniqueCtaFired) {
        uniqueCtaFired = true;
        track("cta_click_unique", common, true);
      }
      return;
    }
    var yt = e.target.closest && e.target.closest("a.yt, #s10 iframe");
    if (yt) track("video_click", { section_id: "s10", video_id: "yrNU07Q7tB0" }, true);
  }, true);

  var exitSent = false;
  function sendExit() {
    if (exitSent) return;
    exitSent = true;
    var staySec = Math.round((Date.now() - startedAt) / 1000);
    if (!engaged10sFired && staySec < 10) {
      track("bounce_under_10s", { transport_type: "beacon", stay_seconds: staySec, max_scroll_pct: maxScrollPct }, false);
    }
    track("page_exit_stay", {
      transport_type: "beacon",
      stay_seconds: staySec,
      engaged_10s: engaged10sFired,
      clicked_cta: uniqueCtaFired,
      max_scroll_pct: maxScrollPct
    }, true);
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") sendExit();
  });
  window.addEventListener("pagehide", sendExit);
})();
</script>
<!-- [T1_AB_BODYEND_END] -->
`;
}

export function cleanAndEnsureTracking(rawHtml, variant) {
  const isB = variant === "b";
  const variantKey = isB ? "B_trust_chair" : "A_strength";
  const variantLabel = isB ? "4주차 B안 (80년 코지마 신뢰 강조)" : "4주차 A안 (제품 강점 강조)";
  const defaultTitle = isB
    ? "코지마 코지비트 | 80년 코지마 무선 EMS 저주파 마사지기 (B)"
    : "코지마 코지비트 | 70g 무선 EMS 저주파 마사지기 (A)";

  let h = String(rawHtml || "");
  if (!/<html[\s>]/i.test(h)) {
    h = `<!DOCTYPE html>\n<html lang="ko"><head><meta charset="utf-8"></head><body>${h}</body></html>`;
  }
  if (!/^<!doctype/i.test(h.trim())) {
    h = "<!DOCTYPE html>\n" + h;
  }

  // Remove any previously injected tracking markers (both new & legacy) and editor helper artifacts
  h = h.replace(/\n?<!-- \[T1_AB_HEAD_START\] -->[\s\S]*?<!-- \[T1_AB_HEAD_END\] -->\n?/g, "");
  h = h.replace(/\n?<!-- \[T1_AB_BODYTOP_START\] -->[\s\S]*?<!-- \[T1_AB_BODYTOP_END\] -->\n?/g, "");
  h = h.replace(/\n?<!-- \[T1_AB_BODYEND_START\] -->[\s\S]*?<!-- \[T1_AB_BODYEND_END\] -->\n?/g, "");
  h = h.replace(/\s*<!-- ===== 코지비트 1팀 4주차 A\/B 테스트 GA4[\s\S]*?<!-- End Google Tag Manager -->\s*/g, "\n");
  h = h.replace(/\s*<!-- Google Tag Manager \(noscript\) -->[\s\S]*?<!-- End Google Tag Manager \(noscript\) -->\s*/g, "\n");
  h = h.replace(/\s*<!-- ===== 코지비트 1팀 노션 누적 KPI 맞춤 A\/B 퍼널 계측[\s\S]*?<\/script>\s*/g, "\n");
  h = h.replace(/\s*<style id="v3-editor-helper-style">[\s\S]*?<\/style>\s*/g, "");
  h = h.replace(/\s+contenteditable="(?:true|false|plaintext-only)"/gi, "");
  h = h.replace(/\s+data-v3-editable="1"/gi, "");
  h = h.replace(/\s+data-v3-selected="1"/gi, "");

  if (!/<title>/i.test(h)) {
    h = h.replace(/<head\b[^>]*>/i, m => `${m}\n<title>${defaultTitle}</title>`);
  }

  const headMatch = h.match(/<head\b[^>]*>/i);
  if (headMatch) {
    const pos = headMatch.index + headMatch[0].length;
    h = h.slice(0, pos) + buildHeadSnippet(variantKey, variantLabel) + h.slice(pos);
  }

  const bodyMatch = h.match(/<body\b[^>]*>/i);
  if (bodyMatch) {
    const pos = bodyMatch.index + bodyMatch[0].length;
    h = h.slice(0, pos) + "\n" + buildBodyTopSnippet() + h.slice(pos);
  }

  const bodyCloseIdx = h.lastIndexOf("</body>");
  if (bodyCloseIdx >= 0) {
    h = h.slice(0, bodyCloseIdx) + buildBodyEndSnippet() + "\n" + h.slice(bodyCloseIdx);
  } else {
    h += buildBodyEndSnippet();
  }

  return h;
}
