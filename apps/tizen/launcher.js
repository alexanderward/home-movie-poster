const statusScreen = document.querySelector('[data-display-url]');
const displayUrl = statusScreen.dataset.displayUrl;
const heading = statusScreen.querySelector('h1');
const message = statusScreen.querySelector('p');

function checkServer() {
  const request = new XMLHttpRequest();
  request.open('HEAD', displayUrl);
  request.timeout = 5000;
  request.onloadend = () => {
    if (request.status === 200) {
      window.location.replace(displayUrl);
      return;
    }
    heading.textContent = 'Server offline';
    message.hidden = false;
    window.setTimeout(checkServer, 3000);
  };
  request.send();
}

checkServer();
