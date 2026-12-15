const tankSuccessMessage = {
  CREATE_TANK: "Tank created successfully",
  GET_TANKS: "Tanks retrieved successfully",
  GET_TANK: "Tank retrieved successfully",
  GET_TANK_PROCESSES: "Tank processes retrieved successfully",
  GET_AVAILABLE_TEMPLATES: "Available process templates retrieved successfully",
  GENERATE_PROCESSES: "Tank processes generated successfully",
  UPDATE_TANK: "Tank updated successfully",
  DELETE_TANK: "Tank deleted successfully",
  UPLOAD_DOCUMENTS: "Documents uploaded successfully",
  RENAME_DOCUMENT: "Document renamed successfully",
  DELETE_DOCUMENT: "Document deleted successfully",
};

// UserActivityLog.action values for the tank page and tank edit page's write endpoints (lowercase snake_case, like
// userAction). Each entry is stored under the acting user, with the tank in its metadata.
const tankAction = {
  UPDATE_TANK: "update_tank",
  CREATE_DOCUMENT: "create_tank_document",
  UPDATE_DOCUMENT: "update_tank_document",
  DELETE_DOCUMENT: "delete_tank_document",
  GENERATE_PROCESSES: "generate_tank_processes",
};

export { tankSuccessMessage, tankAction };
