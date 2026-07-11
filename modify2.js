const fs = require("fs");
const data = JSON.parse(fs.readFileSync("/home/node/workflow.json", "utf8"));
const workflow = data[0];

// 1. Update "Update CRM Deal" node to add the "notes" field (id: bc5049e8-c7e0-4baa-8c2e-67c775e8b570)
const updateDealNode = workflow.nodes.find(n => n.id === "bc5049e8-c7e0-4baa-8c2e-67c775e8b570");
if (updateDealNode) {
  // If notes field is not already present, add it
  const fieldValues = updateDealNode.parameters.fieldsUi.fieldValues;
  const notesField = fieldValues.find(f => f.fieldId === "notes");
  if (!notesField) {
    fieldValues.push({
      fieldId: "notes",
      fieldValue: "={{ (parseInt($('Get Open Deal').item.json.notes) || 0) + 1 }}"
    });
  }
}

// 2. Remove the old Send WhatsApp1 node (id: 359380bf-720a-4a9a-a364-b1394a89fe04)
workflow.nodes = workflow.nodes.filter(n => n.id !== "359380bf-720a-4a9a-a364-b1394a89fe04");

// 3. Create the two separate notification nodes
const createNotifNode = {
  parameters: {
    method: "POST",
    url: "https://nits-crm-521853257134.asia-south1.run.app/api/v1/messages",
    authentication: "genericCredentialType",
    genericAuthType: "httpBearerAuth",
    sendBody: true,
    bodyParameters: {
      parameters: [
        {
          name: "to",
          value: "=919303370455"
        },
        {
          name: "text",
          value: "=🔔 *New Booking Confirmed!*\n👤 Name: {{ $('Get Contact').item.json.name }}\n📅 Date: {{ new Date($('Get many database pages1').item.json.property_date.start).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' }) }}\n⏰ Time: {{ new Date($('Get many database pages1').item.json.property_date.start).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }) }}\n📝 Details: {{ $('Get many database pages1').item.json.property_remark }}"
        }
      ]
    },
    options: {}
  },
  type: "n8n-nodes-base.httpRequest",
  typeVersion: 4.4,
  position: [
    400,
    300
  ],
  id: "send-whatsapp-create-notification",
  name: "Send WhatsApp - Create Notification",
  credentials: {
    httpBearerAuth: {
      id: "FMDHSYw5K0LgHfuB",
      name: "Bearer Auth account"
    }
  }
};

const updateNotifNode = {
  parameters: {
    method: "POST",
    url: "https://nits-crm-521853257134.asia-south1.run.app/api/v1/messages",
    authentication: "genericCredentialType",
    genericAuthType: "httpBearerAuth",
    sendBody: true,
    bodyParameters: {
      parameters: [
        {
          name: "to",
          value: "=919303370455"
        },
        {
          name: "text",
          value: "=🔔 *Booking Rescheduled #{{ $('Update CRM Deal').item.json.notes || 1 }}!*\n👤 Name: {{ $('Get Contact').item.json.name }}\n📅 Date: {{ new Date($('Get many database pages1').item.json.property_date.start).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' }) }}\n⏰ Time: {{ new Date($('Get many database pages1').item.json.property_date.start).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }) }}\n📝 Details: {{ $('Get many database pages1').item.json.property_remark }}"
        }
      ]
    },
    options: {}
  },
  type: "n8n-nodes-base.httpRequest",
  typeVersion: 4.4,
  position: [
    400,
    -100
  ],
  id: "send-whatsapp-update-notification",
  name: "Send WhatsApp - Update Notification",
  credentials: {
    httpBearerAuth: {
      id: "FMDHSYw5K0LgHfuB",
      name: "Bearer Auth account"
    }
  }
};

workflow.nodes.push(createNotifNode, updateNotifNode);

// 4. Update the connections
// Remove old connections to Send WhatsApp1
delete workflow.connections["Update CRM Deal"];
delete workflow.connections["Create CRM Deal"];

// Add new connections
workflow.connections["Update CRM Deal"] = {
  main: [
    [
      {
        node: "Send WhatsApp - Update Notification",
        type: "main",
        index: 0
      }
    ]
  ]
};

workflow.connections["Create CRM Deal"] = {
  main: [
    [
      {
        node: "Send WhatsApp - Create Notification",
        type: "main",
        index: 0
      }
    ]
  ]
};

// Set to active in the JSON
workflow.active = true;

// Write the modified JSON back
fs.writeFileSync("/home/node/workflow_modified.json", JSON.stringify(data, null, 2), "utf8");
console.log("Successfully modified workflow JSON with separate reschedule notifications!");
