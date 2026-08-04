(function () {
  "use strict";

  // Add the international checkout URL here after the payment account is approved.
  var internationalCheckoutUrl = "";
  var params = new URLSearchParams(window.location.search);
  var requestedLanguage = params.get("lang");
  var browserLanguage = "";

  try {
    browserLanguage = chrome.i18n.getUILanguage();
  } catch (error) {
    browserLanguage = navigator.language || "en";
  }

  var language = requestedLanguage === "zh" || requestedLanguage === "en"
    ? requestedLanguage
    : (/^zh\b/i.test(browserLanguage) ? "zh" : "en");

  function switchLanguage(nextLanguage) {
    params.set("lang", nextLanguage);
    window.location.search = params.toString();
  }

  function checkoutControl() {
    if (/^https?:\/\//i.test(internationalCheckoutUrl)) {
      return '<a class="button" href="' + internationalCheckoutUrl + '" target="_blank" rel="noreferrer">Get founder access</a>';
    }
    return '<span class="button disabled" aria-disabled="true">International checkout coming soon</span>';
  }

  function renderEnglishPage() {
    document.documentElement.lang = "en";
    document.title = "Upgrade Tuzhua Image Grabber";
    document.querySelector("main").innerHTML = [
      '<header>',
      '  <div class="header-row">',
      '    <h1>Upgrade Tuzhua</h1>',
      '    <button id="pricingLanguageToggle" class="language-button" type="button">中文</button>',
      '  </div>',
      '  <p>Start free, then upgrade once Tuzhua becomes part of your regular image collection workflow.</p>',
      '</header>',
      '<section class="notice" aria-label="Free plan reminder">',
      '  <div><strong>Your downloads stay local and the free plan remains available</strong><span>Pro is for faster organization, repeat batch work, and long-term reference collection.</span></div>',
      '  <a class="button" href="#plans">View plans</a>',
      '</section>',
      '<section id="plans" class="plans global-plans" aria-label="Plans">',
      '  <article class="plan">',
      '    <h2>Free</h2><div class="price">$0 <small>always available</small></div>',
      '    <p class="summary">Scan, filter, preview, and download images with a daily allowance.</p>',
      '    <ul><li>40 downloads per day</li><li>Large-image and format filters</li><li>Local processing with no image uploads</li></ul>',
      '    <span class="button disabled" aria-disabled="true">Keep using free</span>',
      '  </article>',
      '  <article class="plan featured">',
      '    <span class="badge">FIRST 100</span>',
      '    <h2>Founder Pro</h2><div class="price">$6.99 <small>one-time</small></div>',
      '    <p class="summary">Early access for people who want the complete organization workflow.</p>',
      '    <ul><li>Unlimited batch downloads</li><li>Automatic deduplication and organization</li><li>Lifetime license for founder customers</li></ul>',
      checkoutControl(),
      '  </article>',
      '  <article class="plan">',
      '    <span class="badge">REGULAR</span>',
      '    <h2>Pro</h2><div class="price">$9.99 <small>one-time</small></div>',
      '    <p class="summary">The regular one-time price after the first 100 founder licenses.</p>',
      '    <ul><li>All Pro organization tools</li><li>No recurring subscription</li><li>Designed for repeat reference collection</li></ul>',
      '    <span class="button disabled" aria-disabled="true">Available after founder launch</span>',
      '  </article>',
      '</section>',
      '<section class="next-step"><p><strong>International checkout:</strong> a separate English payment page is being prepared. English users will not be redirected to the Chinese Afdian checkout.</p></section>'
    ].join("");
  }

  if (language === "en") renderEnglishPage();

  var toggle = document.querySelector("#pricingLanguageToggle");
  if (toggle) {
    toggle.addEventListener("click", function () {
      switchLanguage(language === "en" ? "zh" : "en");
    });
  }
})();
