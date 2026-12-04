// Reads the clipboard for {clipboard}. Service workers cannot, so this hidden page does it.
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.target !== 'offscreen' || msg.type !== 'read-clipboard') return false;
  const t = /** @type {HTMLTextAreaElement} */ (document.getElementById('t'));
  t.value = '';
  t.focus();
  document.execCommand('paste');
  sendResponse(t.value);
  return false;
});
