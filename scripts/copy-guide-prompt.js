const copyPromptButton = document.getElementById("copy-photo-prompt");
const promptText = document.getElementById("photo-prompt");
const promptStatus = document.getElementById("photo-prompt-status");

if (navigator.clipboard?.writeText) {
  copyPromptButton.hidden = false;
  copyPromptButton.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(promptText.textContent.trim());
      promptStatus.textContent = "Prompt copied.";
    } catch {
      promptStatus.textContent = "Select the prompt text to copy it.";
    }
  });
}
