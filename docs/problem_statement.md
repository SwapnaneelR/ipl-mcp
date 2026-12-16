# **Engineering take home assignment** 

Build a chat app for a person who usually opens a spreadsheet to answer questions. Choose a  dataset you can share and a user who would care about it. For example, someone exploring their listening history might ask, “I have a 30-minute commute. Can you make me a playlist from the songs I played most in March? Fill as much of the ride as you can without going over, use each artist only once, and tell me how long the playlist runs.” 

Timing. Submit within 24 hours of your agreed start time. We’ll provide Sarvam model credits. 

## **What to build** 

Choose the dataset, database, client, and MCP tools that fit your user. You also choose the language and libraries. Questions about the requirements or model access are welcome. Use Docker Compose for the backend services. The database can run separately or be embedded in the MCP server. 

- Database. Choose a dataset with at least 1000 records. At least one example question should compare groups or summarize multiple records. Include the dataset in your repository and load it automatically on first startup. 

- MCP server. Expose read-only tools through the Model Context Protocol (MCP). Choose tool names and inputs that fit the questions your user will ask. 

- Chat client and service. Build one client of your choice, such as a mobile, web, or desktop app. A user should be able to ask a question and read the answer. Power the chat with DeepSeek V4.1 Flash through Sarvam Token Factory. The chat service should discover the MCP tools, let the model select a tool, call it through MCP, and return the result to the model. 

Once the documented prerequisites and SARVAM_API_KEY are in place, one command from a fresh clone should start the backend and make the client ready to open. docker compose up --build or a launch script that also starts a native client is fine. Include a test that checks a tool’s answer against known data and runs without model credits. 

## **What to submit** 

1. Code. Send a repository link with the source, dataset, and a short README. Tell us who the app is for, where to open it, and how to run the test. Give us three questions to try and the expected result for each. Include a lookup, a question that requires your app to apply a rule or combine results into a recommendation, and a question the data can’t answer. Use your automated test to show that the rule works on a small, known input. 

2. Coding-agent sessions, if used. If you used an AI coding agent to build the app, share a transcript export or a readable session link for the conversations you used on this assignment. We’re interested in what you asked and how you checked the result. Remove credentials and unrelated personal information before sharing. If you worked without a coding agent, just say so. 

3. Short demo. Send a screen recording of about two minutes. Ask one question in the running app, show the tool call and its result (a terminal log is fine), and show how you checked the answer against the dataset. 

4. Design decisions (one page maximum). Include a short note in your repository. Explain why your database fits one question your user will ask, then describe one other choice you made while building the app. For each, tell us what you chose, what led you to it, and one trade-off you accepted. Mention one thing you deliberately left out and why. A few bullets are enough. 

## **Interview walkthrough** 

During the first 10–15 minutes of the next interview, we’ll change one detail in one of your example questions, such as a month or a category. Walk us through the tool call and show how you’d check the new answer against the data. 

