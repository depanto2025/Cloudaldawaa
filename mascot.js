// Interactive Reactive Cartoon Cloud Mascot ("كلاودي")
(() => {
  const mascot = document.getElementById('cloud-mascot');
  if (!mascot) return;

  const pupils = document.getElementById('mascot-pupils');
  const mouth = document.getElementById('mascot-mouth');
  const speech = document.getElementById('mascot-speech');
  const dropArea = document.getElementById('drop-area');
  const progressBox = document.getElementById('upload-progress-container');
  const browseBtn = document.getElementById('btn-browse-files');
  const cameraBtn = document.getElementById('btn-trigger-camera');

  const isAr = () => (document.documentElement.lang || 'ar') === 'ar';

  const MOUTHS = {
    idle: 'M84 88 Q93 96 102 88',
    excited: 'M86 86 Q93 99 100 86 Q93 84 86 86',
    uploading: 'M85 90 Q93 86 101 90',
    success: 'M81 86 Q93 102 105 86'
  };

  let currentState = 'idle';
  const setState = (state) => {
    if (currentState === state) return;
    currentState = state;
    mascot.className = `cloud-mascot state-${state}`;

    if (mouth) {
      mouth.setAttribute('d', MOUTHS[state] || MOUTHS.idle);
    }

    if (speech) {
      const ar = isAr();
      const labels = {
        idle: ar ? 'مستعد لاستقبال ملفاتك الآن!' : 'Ready to receive your files!',
        excited: ar ? 'أفلت الملفات الآن لالتقاطها!' : 'Release to catch your files!',
        attentive: ar ? 'اختر الصورة أو افتح الكاميرا' : 'Pick files or snap a photo',
        uploading: ar ? 'جاري الرفع السريع عبر 4 مسارات...' : 'Fast 4-lane parallel upload...',
        success: ar ? 'تم استلام ملفاتك بنجاح ✓' : 'Files received safely ✓'
      };
      speech.textContent = labels[state] || labels.idle;
    }
  };

  // 1. Cursor-tracking pupils (like interactive login characters)
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    document.addEventListener('pointermove', (e) => {
      if (!pupils || currentState === 'uploading') return;
      const rect = mascot.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = Math.max(-4.5, Math.min(4.5, (e.clientX - cx) / 55));
      const dy = Math.max(-3.5, Math.min(3.5, (e.clientY - cy) / 55));
      pupils.style.transform = `translate(${dx}px, ${dy}px)`;
    }, { passive: true });
  }

  // 2. React to Drag & Drop on dropArea
  if (dropArea) {
    dropArea.addEventListener('dragenter', () => setState('excited'));
    dropArea.addEventListener('dragover', () => setState('excited'));
    dropArea.addEventListener('dragleave', (e) => {
      if (!dropArea.contains(e.relatedTarget)) setState('idle');
    });
    dropArea.addEventListener('drop', () => setState('uploading'));
  }

  // 3. React attentively when hovering Browse / Camera buttons
  [browseBtn, cameraBtn].forEach((btn) => {
    if (!btn) return;
    btn.addEventListener('mouseenter', () => {
      if (currentState === 'idle') setState('attentive');
    });
    btn.addEventListener('mouseleave', () => {
      if (currentState === 'attentive') setState('idle');
    });
  });

  // 4. Observe Upload Progress Container for real Uploading / Success states
  if (progressBox) {
    const observer = new MutationObserver(() => {
      const isHidden = progressBox.classList.contains('hidden');
      const isComplete = progressBox.classList.contains('is-complete');
      if (isComplete) {
        setState('success');
      } else if (!isHidden) {
        setState('uploading');
      } else if (currentState === 'success' || currentState === 'uploading') {
        setState('idle');
      }
    });
    observer.observe(progressBox, { attributes: true, attributeFilter: ['class'] });
  }
})();
