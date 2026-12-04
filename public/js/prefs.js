(function () {
  try {
    if (localStorage.getItem('jg-sb') === '1') document.documentElement.classList.add('sb-collapsed');
  } catch (e) {  }
})();