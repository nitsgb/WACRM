const fs = require("fs");
const data = JSON.parse(fs.readFileSync("/home/node/scheduler.json", "utf8"));
const workflow = data[0];

const generateOffsetsNode = workflow.nodes.find(n => n.id === "e9c8f4bd-1f67-48b8-a252-402042d0817a");
if (generateOffsetsNode) {
  let jsCode = generateOffsetsNode.parameters.jsCode;
  
  // Replace the offsets array line
  jsCode = jsCode.replace(
    "const offsets = [-2, -1, 0, 1, 2, 4, 7, 15];",
    "const offsets = [-2, -1, 0, 1, 2, 4, 7, 15, 30];"
  );
  
  // Replace the templatesMap block
  const oldTemplatesMap = `const templatesMap = {
  '-2': 'appointment_reminder_2d',
  '-1': 'appointment_reminder_1d',
  '0': 'appointment_reminder_today',
  '1': 'noshow_followup_day_1',
  '2': 'noshow_followup_day_2',
  '4': 'noshow_followup_day_4',
  '7': 'noshow_followup_day_7',
  '15': 'noshow_followup_day_15'
};`;

  const newTemplatesMap = `const templatesMap = {
  '-2': 'appointment_reminder_2d',
  '-1': 'appointment_reminder_1d',
  '0': 'appointment_reminder_today',
  '1': 'noshow_followup_day_1',
  '2': 'noshow_followup_day_2',
  '4': 'noshow_followup_day_4',
  '7': 'noshow_followup_day_7',
  '15': 'noshow_followup_day_15',
  '30': 'noshow_followup_day_30'
};`;

  jsCode = jsCode.replace(oldTemplatesMap, newTemplatesMap);
  generateOffsetsNode.parameters.jsCode = jsCode;
}

// Set active status in JSON to true
workflow.active = true;

// Write modified scheduler json
fs.writeFileSync("/home/node/scheduler_modified.json", JSON.stringify(data, null, 2), "utf8");
console.log("Successfully patched scheduler workflow JSON with +30 day offset!");
