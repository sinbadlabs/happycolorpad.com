const feedbackForm = document.querySelector('#feedback-form');
const feedbackFields = feedbackForm.querySelector('fieldset');
const feedbackMessage = feedbackForm.elements.message;
const feedbackButton = feedbackForm.querySelector('button');
const feedbackStatus = document.querySelector('#feedback-status');
const feedbackChallenge = document.querySelector('#feedback-turnstile');
const feedbackVerification = document.querySelector('#feedback-verification');
const turnstileApi = window.turnstile;
let feedbackWidgetId;
let feedbackToken = '';
let submittingFeedback = false;

function setFeedbackVerification(token, status = '') {
  feedbackToken = token;
  feedbackButton.disabled = submittingFeedback || !token;
  feedbackVerification.textContent = status;
}

const verificationPrompt = feedbackVerification.textContent;
function showVerificationError() {
  setFeedbackVerification('', 'The security check could not complete. You can also email support.');
}

feedbackFields.disabled = false;
window.addEventListener('load', () => {
  if (!turnstileApi) {
    showVerificationError();
    return;
  }

  try {
    feedbackWidgetId = turnstileApi.render(feedbackChallenge, {
      sitekey: feedbackChallenge.dataset.sitekey,
      action: feedbackChallenge.dataset.action,
      appearance: 'interaction-only',
      size: window.matchMedia('(max-width: 340px)').matches ? 'compact' : 'flexible',
      'response-field': false,
      callback: (token) => setFeedbackVerification(token),
      'expired-callback': () => setFeedbackVerification('', verificationPrompt),
      'timeout-callback': () => setFeedbackVerification('', verificationPrompt),
      'error-callback': showVerificationError,
      'unsupported-callback': showVerificationError,
    });
  } catch {
    showVerificationError();
  }
}, { once: true });

feedbackMessage.addEventListener('input', () => {
  feedbackMessage.setCustomValidity('');
});

feedbackForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submittingFeedback || !feedbackToken) return;

  const message = feedbackMessage.value.trim();
  if (!message) {
    feedbackMessage.setCustomValidity('Enter a message before sending.');
    feedbackMessage.reportValidity();
    return;
  }

  const data = new FormData(feedbackForm);
  data.set('message', message);
  data.set('cf-turnstile-response', feedbackToken);
  submittingFeedback = true;
  setFeedbackVerification('');
  feedbackMessage.readOnly = true;
  feedbackStatus.textContent = 'Sending your feedback…';

  try {
    const response = await fetch(feedbackForm.action, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: data,
    });

    if (response.status !== 200 || (await response.json()).ok !== true) {
      throw new Error('The feedback service did not accept the submission.');
    }

    feedbackForm.reset();
    feedbackStatus.textContent = 'Thanks for sharing your feedback!';
  } catch {
    feedbackStatus.textContent = 'We couldn’t send your feedback. Please try again.';
  } finally {
    submittingFeedback = false;
    feedbackMessage.readOnly = false;
    setFeedbackVerification('', verificationPrompt);
    try {
      turnstileApi.reset(feedbackWidgetId);
    } catch {
      showVerificationError();
    }
  }
});
