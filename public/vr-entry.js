// Keep the immersive entry available even if scene startup or XR detection fails.
(() => {
  const bar = document.querySelector('#vr-entry');
  const button = document.querySelector('#enter');
  const status = document.querySelector('#vr-status');
  let renderer;
  let opening = false;
  let unavailable = '';
  let returnFocus = false;
  const questLink = document.createElement('a');
  questLink.href = 'https://www.oculus.com/open_url/?url=' + encodeURIComponent(location.href);
  questLink.textContent = 'Open this page on your Quest from your phone';

  function explain(message, offerLink = false) {
    status.replaceChildren(document.createTextNode(message));
    if (offerLink) status.append(' ', questLink, '.');
  }

  new ResizeObserver(() => document.body.style.setProperty('--entry-height', bar.offsetHeight + 'px')).observe(bar);

  function detect() {
    if (!isSecureContext) {
      unavailable = 'VR needs HTTPS. Open the secure site address in Meta Quest Browser.';
    } else if (!navigator.xr) {
      unavailable = 'This browser does not expose WebXR. Open the link directly in Meta Quest Browser on your headset.';
    } else if (document.permissionsPolicy?.allowsFeature('xr-spatial-tracking') === false
      || document.featurePolicy?.allowsFeature('xr-spatial-tracking') === false) {
      unavailable = 'This window blocks VR. Open the page directly in Meta Quest Browser, outside the app that opened the link.';
    }
    if (unavailable) explain(unavailable, true);
  }

  button.addEventListener('click', async () => {
    if (opening) return;
    if (unavailable) { explain(unavailable, true); return; }
    if (!renderer) { explain('The forest is still loading. Try Enter VR again in a moment.'); return; }

    opening = true;
    let session;
    button.disabled = true;
    try {
      // The headset requires a button press to request an immersive session.
      session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking'] });
      await renderer.xr.setSession(session);
    } catch (error) {
      if (session) await session.end().catch(() => {});
      const messages = {
        NotAllowedError: 'VR permission was declined or blocked. Allow the headset or spatial-tracking request and try again.',
        SecurityError: 'VR access is blocked in this window. Open the site directly in Meta Quest Browser and allow headset access.',
        NotSupportedError: 'This browser could not start immersive VR. Open this page in Meta Quest Browser on your headset.',
        InvalidStateError: 'Another immersive session may be open. Exit it, return here, and try again.',
      };
      explain(messages[error.name] || 'The headset could not start VR. Reload this page in Meta Quest Browser and try again.', true);
      console.warn('Immersive VR entry failed:', error.name, error.message);
    } finally {
      opening = false;
      button.disabled = false;
    }
  });

  detect();
  window.clearingVR = {
    failed() {
      unavailable = 'The 3D scene could not load. Reload the page in Meta Quest Browser and check that graphics are enabled.';
      explain(unavailable, true);
    },
    ready(sceneRenderer) {
      renderer = sceneRenderer;
      if (!unavailable) {
        status.textContent = 'In your headset, select Enter VR to step into the clearing.';
        if (navigator.xr) navigator.xr.isSessionSupported('immersive-vr').then(supported => {
          if (!supported && !opening && !unavailable) {
            explain('This browser reports that immersive VR is unavailable. Use Meta Quest Browser on the headset.', true);
          }
        }).catch(() => {});
      }
      renderer.xr.addEventListener('sessionstart', () => {
        returnFocus = document.activeElement === button;
        bar.hidden = true;
      });
      renderer.xr.addEventListener('sessionend', () => {
        bar.hidden = false;
        if (returnFocus) button.focus();
      });
    },
  };
})();
