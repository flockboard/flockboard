let counter = 0;

// Short, sortable, process-unique ids. Not globally unique; fine for a single node.
export function newId(prefix) {
    counter += 1;
    return `${prefix}_${Date.now().toString(36)}${counter.toString(36).padStart(4, "0")}`;
}
