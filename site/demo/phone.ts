/** On a phone the list of goons and chats slides over the talk. Goons itself is a program for Windows and never gets this narrow. */
const root = document.documentElement
document.addEventListener('click', (e) => {
  const t = e.target as Element, chat = t.closest('.rail [data-v=chat], .rail .mk')
  if (chat && document.querySelector('.tl')) root.dataset.list = root.dataset.list ? '' : '1'
  else if (t.closest('[data-do=room], [data-do=chat-new], .rail button, .ch')) root.dataset.list = ''
}, true)
