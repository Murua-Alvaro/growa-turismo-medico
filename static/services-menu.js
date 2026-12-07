(() => {
 'use strict';
 document.addEventListener('click', event => {
   for (const menu of document.querySelectorAll('.services-menu[open]')) {
     if (!menu.contains(event.target) || event.target.closest('.services-dropdown a')) menu.open=false;
   }
 });
 document.addEventListener('keydown', event => {
   if(event.key !== 'Escape') return;
   for(const menu of document.querySelectorAll('.services-menu[open]')) {
     menu.open=false;menu.querySelector('summary')?.focus();
   }
 });
})();