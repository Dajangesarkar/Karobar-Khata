(() => {
  const translations = {
    'Welcome back': 'फेरि स्वागत छ',
    'Login karein apni shop ka dashboard dekhne kay liye': 'आफ्नो पसलको ड्यासबोर्ड हेर्न लगइन गर्नुहोस्',
    'Email': 'इमेल',
    'Password': 'पासवर्ड',
    'Log in': 'लगइन',
    'Account nahi hai?': 'खाता छैन?',
    'Sign up karein': 'साइन अप गर्नुहोस्',
    'Apni shop ka account banayen': 'आफ्नो पसलको खाता बनाउनुहोस्',
    'Sign up kar kay apna khaali dashboard shuru karein': 'साइन अप गरेर आफ्नो ड्यासबोर्ड सुरु गर्नुहोस्',
    'Aapka naam': 'तपाईंको नाम',
    'Kam az kam 6 characters': 'कम्तीमा ६ अक्षर',
    'Account banayen': 'खाता बनाउनुहोस्',
    'Pehle se account hai?': 'पहिल्यै खाता छ?',
    'Log in karein': 'लगइन गर्नुहोस्',
  };
  const button = document.querySelector('[data-auth-language]');
  const language = localStorage.getItem('karobar-language') === 'ne' ? 'ne' : 'en';
  const originals = new WeakMap();

  function applyLanguage(next){
    document.documentElement.lang = next;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while((node = walker.nextNode())){
      if(!originals.has(node)) originals.set(node, node.nodeValue);
      const original = originals.get(node);
      const text = original.trim();
      node.nodeValue = next === 'ne' && translations[text]
        ? original.replace(text, translations[text])
        : original;
    }
    button.textContent = next === 'ne' ? 'English' : 'नेपाली';
    localStorage.setItem('karobar-language', next);
  }

  button.addEventListener('click', () => {
    applyLanguage(document.documentElement.lang === 'ne' ? 'en' : 'ne');
  });
  applyLanguage(language);
})();
