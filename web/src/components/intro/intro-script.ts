/**
 * Synchronous head script that decides before first paint whether to show
 * the brand preloader (`data-intro="on"`) or skip it (`data-intro="off"`).
 * Also marks `html.js` so reveal animations only hide elements when JS is active.
 */

const DEV_OVERRIDE_SNIPPET =
  process.env.NODE_ENV !== "production"
    ? 'if(location.search.indexOf("intro=1")!==-1){d.dataset.intro="on";d.dataset.introForce="1";window.__prolinkIntroStart=performance.now();return;}'
    : "";

export const INTRO_HEAD_SCRIPT = `(function(){var d=document.documentElement;d.classList.add("js");try{var sd=navigator.connection&&navigator.connection.saveData===true;if(sd){d.dataset.saveData="1";}${DEV_OVERRIDE_SNIPPET}var p=location.pathname.replace(/\\/+$/,"")||"/";p=p.replace(/^\\/(en|ur)(?=\\/|$)/,"")||"/";var ok={"/":1,"/services":1,"/features":1,"/about":1,"/faqs":1,"/contact":1,"/privacy-policy":1};if(!ok[p]||location.hash){d.dataset.intro="off";return;}var rm=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;var nav=performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];var nt=nav&&nav.type;if(rm||sd||nt==="reload"||nt==="back_forward"){d.dataset.intro="off";return;}var k="prolink:intro-seen";if(sessionStorage.getItem(k)){d.dataset.intro="off";return;}sessionStorage.setItem(k,"1");window.__prolinkIntroStart=performance.now();d.dataset.intro="on";}catch(e){d.dataset.intro="off";}})();`;
