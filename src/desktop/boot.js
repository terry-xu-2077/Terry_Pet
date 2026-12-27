window.__TAURI__.core.invoke('render_mode').catch(() => 'legacy').then(mode => {
  const script = document.createElement('script');
  script.src = mode === 'single' ? 'overlay.js' : 'pet.js';
  document.body.append(script);
});
