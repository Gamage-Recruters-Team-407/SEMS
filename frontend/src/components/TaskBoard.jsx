import TaskCard from "./TaskCard";

const COLUMNS = ["To Do", "In Progress", "Review", "Completed"];

const TaskBoard = ({ tasks, onView, onEdit, onDelete }) => {
  const tasksByStatus = COLUMNS.reduce((grouped, status) => {
    grouped[status] = tasks.filter((task) => task.status === status);
    return grouped;
  }, {});

  return (
    <div className="tw-board" aria-label="Tasks by workflow status">
      {COLUMNS.map((status) => (
        <section className="tw-column" data-status={status} key={status}
          aria-label={`${status}: ${tasksByStatus[status].length} tasks`}>
          <header className="tw-column-header">
            <h2>{status === "Review" ? "In Review" : status}</h2>
            <span className="tw-column-count">{tasksByStatus[status].length}</span>
          </header>
          <div className="tw-column-list">
            {tasksByStatus[status].map((task) => (
              <TaskCard
                key={task._id}
                task={task}
                onView={onView}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
            {tasksByStatus[status].length === 0 && (
              <div className="tw-empty">
                <span>No tasks in this stage.</span>
              </div>
            )}
          </div>
        </section>
      ))}
    </div>
  );
};

export default TaskBoard;
