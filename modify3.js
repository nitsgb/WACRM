const fs = require("fs");
const data = JSON.parse(fs.readFileSync("/home/node/workflow.json", "utf8"));
const workflow = data[0];

// 1. Update the "Update CRM Deal" node to use optional chaining to prevent expression errors (id: bc5049e8-c7e0-4baa-8c2e-67c775e8b570)
const updateDealNode = workflow.nodes.find(n => n.id === "bc5049e8-c7e0-4baa-8c2e-67c775e8b570");
if (updateDealNode) {
  const fieldValues = updateDealNode.parameters.fieldsUi.fieldValues;
  const notesField = fieldValues.find(f => f.fieldId === "notes");
  if (notesField) {
    notesField.fieldValue = "={{ (parseInt($('Get Open Deal').item?.json?.notes) || 0) + 1 }}";
  } else {
    fieldValues.push({
      fieldId: "notes",
      fieldValue: "={{ (parseInt($('Get Open Deal').item?.json?.notes) || 0) + 1 }}"
    });
  }
}

// 2. Set to active in the JSON
workflow.active = true;

// Write the modified JSON back
fs.writeFileSync("/home/node/workflow_modified.json", JSON.stringify(data, null, 2), "utf8");
console.log("Successfully modified workflow JSON with safe optional chaining for notes!");
