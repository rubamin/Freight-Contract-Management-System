// Message of a master bulk upload, with the reason of every failed row.
export const toBulkUploadMessage = ({ message, data }) => {
  const errors = data?.errors || [];
  return { type: errors.length ? "warning" : "success", text: message, errors };
};
