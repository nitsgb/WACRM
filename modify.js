const fs = require("fs");
const data = JSON.parse(fs.readFileSync("/home/node/workflow.json", "utf8"));
const workflow = data[0];

// 1. Expose "Date" in the Notion update node (id: b075838b-5a96-483b-b53d-9d4c02179951)
const notionUpdateNode = workflow.nodes.find(n => n.id === "b075838b-5a96-483b-b53d-9d4c02179951");
if (notionUpdateNode) {
  notionUpdateNode.parameters.propertiesUi = {
    propertyValues: [
      {
        key: "Date|date",
        date: "={{ /*n8n-auto-generated-fromAI-override*/ $fromAI(\"propertyValues1_Date\", \"The new date and time of the appointment requested by the customer.\", \"string\") }}"
      }
    ]
  };
}

// 2. Fix "If Deal Exists" node conditions (id: c81dace3-c5af-47bf-8e31-f92acfd6d93e)
const ifDealExistsNode = workflow.nodes.find(n => n.id === "c81dace3-c5af-47bf-8e31-f92acfd6d93e");
if (ifDealExistsNode) {
  ifDealExistsNode.parameters.conditions = {
    options: {
      caseSensitive: true,
      leftValue: "",
      typeValidation: "strict",
      version: 3
    },
    conditions: [
      {
        id: "deal-exists-id",
        leftValue: "={{ $json.id ? 'yes' : 'no' }}",
        operator: {
          type: "string",
          operation: "equals",
          singleValue: true
        },
        rightValue: "yes"
      }
    ],
    combinator: "and"
  };
}

// 3. Add the Notion Search Booking node to the nodes array if it doesn't exist
let searchNode = workflow.nodes.find(n => n.id === "notion-search-booking-node");
if (!searchNode) {
  searchNode = {
    parameters: {
      resource: "databasePage",
      operation: "getAll",
      databaseId: {
        __rl: true,
        value: "2ca00a57-2586-80be-92c2-c1b1cd9c779e",
        mode: "list",
        cachedResultName: "My Task List",
        cachedResultUrl: "https://app.notion.com/p/2ca00a57258680be92c2c1b1cd9c779e"
      },
      limit: 1,
      filterType: "manual",
      matchType: "allFilters",
      filters: {
        conditions: [
          {
            key: "Task|title",
            condition: "contains",
            titleValue: "={{ /*n8n-auto-generated-fromAI-override*/ $fromAI(\"Customer_Name\", \"The name of the customer to search for.\", \"string\") }}"
          }
        ]
      },
      options: {}
    },
    type: "n8n-nodes-base.notionTool",
    typeVersion: 2.2,
    position: [
      -1590,
      -120
    ],
    id: "notion-search-booking-node",
    name: "Notion Search Booking",
    credentials: {
      notionApi: {
        id: "7zf0HELdjQpCVF32",
        name: "Notion account"
      }
    }
  };
  workflow.nodes.push(searchNode);
}

// 4. Update the connections to link Notion Search Booking to the AI Agent
if (!workflow.connections["Notion Search Booking"]) {
  workflow.connections["Notion Search Booking"] = {
    ai_tool: [
      [
        {
          node: "AI Agent",
          type: "ai_tool",
          index: 0
        }
      ]
    ]
  };
}

// 5. Update the system message of the AI Agent (id: 98beb469-e841-4102-9205-dfb277d086ea)
const agentNode = workflow.nodes.find(n => n.id === "98beb469-e841-4102-9205-dfb277d086ea");
if (agentNode) {
  let message = agentNode.parameters.options.systemMessage;
  
  const newReschedulingBlock = `* **RESCHEDULING / UPDATING AN EXISTING BOOKING**:
  1. If the customer asks to change, reschedule, or update their booking date or time, you **MUST NOT** create a new page.
  2. You **MUST** first use the **\\\`Notion Search Booking\\\`** tool (passing the customer's name) to search for their existing database page.
  3. If you find the booking, use the **\\\`Notion update\\\`** tool to change the \\\`Date\\\` property of that page to the new requested date.
  4. Once updated, confirm the reschedule to the customer.`;

  message = message.replace(/\* \*\*RESCHEDULING \/ UPDATING AN EXISTING BOOKING\*\*:[^]*?\* \*\*CONFIRMATION TEXT RULE\*\*/, newReschedulingBlock + "\n\n* **CONFIRMATION TEXT RULE**");
  agentNode.parameters.options.systemMessage = message;
}

// Write the modified JSON back
fs.writeFileSync("/home/node/workflow_modified.json", JSON.stringify(data, null, 2), "utf8");
console.log("Successfully modified workflow JSON!");
