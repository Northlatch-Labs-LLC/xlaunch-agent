# Playwright Browser Agent

## Description

The Playwright Browser Agent skill allows agents to interact with web pages using the Playwright browser capability. This skill is designed for automated browsing, form filling, navigation, and interaction with web elements as if a user were performing these actions.

## Purpose

This skill is intended for agents that need to perform web-based tasks such as:
- Navigating to specific web pages.
- Filling out and submitting forms.
- Interacting with web elements (e.g., clicking buttons, selecting dropdowns).
- Capturing screenshots or performing other browser-based actions.

## Key Features

- **Web Navigation**: Open and navigate to any URL.
- **Element Interaction**: Click buttons, fill forms, and interact with web elements.
- **Screenshot Capture**: Take screenshots of web pages.
- **Text Extraction**: Extract text from web pages.
- **Form Handling**: Fill out and submit forms.

## Usage Instructions

### Prerequisites

- The Playwright browser capability must be mounted in the agent's preset.
- The agent must have the necessary permissions to interact with the browser.

### How to Use

1. **Open a URL**: Navigate to a specific webpage.
   ```
   browser.open("https://example.com")
   ```

2. **Interact with Elements**: Locate and interact with elements on the page.
   ```
   browser.click("button#submit")
   browser.type("input#username", "user123")
   ```

3. **Capture Screenshots**: Take a screenshot of the current page.
   ```
   browser.screenshot()
   ```

4. **Extract Text**: Extract text from specific elements.
   ```
   text = browser.read("div.content")
   ```

## Capabilities

- **Browser Control**: Full control over the browser instance.
- **Automation**: Automate repetitive web tasks.
- **Testing**: Simulate user interactions for testing purposes.

## Limitations

- **Browser Stability**: Ensure the browser is stable and not overloaded.
- **Dynamic Content**: Some dynamic content may not be captured immediately.
- **Permissions**: Ensure the agent has the necessary permissions to interact with the browser.

## Example Workflow

1. **Navigate to a Website**: Open a webpage.
   ```
   browser.open("https://example.com/login")
   ```

2. **Fill Out Login Form**: Fill in the login credentials.
   ```
   browser.type("input#username", "username")
   browser.type("input#password", "password")
   browser.click("button#login")
   ```

3. **Verify Login**: Check if the login was successful.
   ```
   text = browser.read("h1")
   if "Welcome" in text:
       print("Login successful!")
   ```

## Skill Metadata

```yaml
name: playwright-browser-agent
kind: skill
whenToUse: "When an agent needs to perform automated web tasks such as navigation, form filling, and element interaction."
description: "A skill that allows agents to interact with web pages using Playwright browser capability."
```