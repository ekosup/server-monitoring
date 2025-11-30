// Import Alpine.js
import Alpine from "alpinejs";

// Import Lucide icons
import { createIcons, icons } from "lucide";

// Make Alpine available globally
window.Alpine = Alpine;

// Initialize Lucide icons function
window.lucide = {
 createIcons: () => createIcons({ icons }),
};

// Function to refresh icons (for dynamic content)
window.refreshIcons = () => {
 createIcons({ icons });
};

// Initialize icons immediately when script loads
createIcons({ icons });

// NOTE: Alpine.start() is NOT called here!
// It will be called after app modules are loaded.
// See the end of the bundled script.
