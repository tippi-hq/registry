/**
 * The fixed category list, mirroring Composio's toolkit categories
 * (composio.dev/toolkits) so both connector routes group the same way in the app.
 * Ids must match the enum in schema/connector.v1.json (a test enforces this).
 */
export const CATEGORIES = [
  { id: "developer-tools-and-devops", name: "Developer Tools & DevOps" },
  { id: "collaboration-and-communication", name: "Collaboration & Communication" },
  { id: "ai-and-machine-learning", name: "AI & Machine Learning" },
  { id: "document-and-file-management", name: "Document & File Management" },
  { id: "productivity-and-project-management", name: "Productivity & Project Management" },
  { id: "crm", name: "CRM" },
  { id: "entertainment-and-media", name: "Entertainment & Media" },
  { id: "education-and-lms", name: "Education & LMS" },
  { id: "design-and-creative-tools", name: "Design & Creative Tools" },
  { id: "marketing-and-social-media", name: "Marketing & Social Media" },
  { id: "scheduling-and-booking", name: "Scheduling & Booking" },
  { id: "e-commerce", name: "E-commerce" },
  { id: "finance-and-accounting", name: "Finance & Accounting" },
  { id: "sales-and-customer-support", name: "Sales & Customer Support" },
  { id: "hr-and-recruiting", name: "HR & Recruiting" },
  { id: "social-media", name: "Social Media" },
  { id: "workflow-automation", name: "Workflow Automation" },
  { id: "data-and-analytics", name: "Data & Analytics" },
  { id: "advertising-and-marketing", name: "Advertising & Marketing" },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]["id"];
