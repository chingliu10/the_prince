// This file now handles logic for the ENTIRE arsenal page

document.addEventListener('DOMContentLoaded', () => {
    
    // --- Project Modal Elements ---
    const projectModalBackdrop = document.getElementById('project-modal-backdrop');
    const projectForm = document.getElementById('project-update-form');
    const projectModalTitle = document.getElementById('modal-title');
    const projectModalId = document.getElementById('modal-project-id');
    const projectModalStatus = document.getElementById('modal-status');
    const projectModalProgress = document.getElementById('modal-progress');
    const btnProjectCancel = document.getElementById('btn-cancel');

    // --- Book Modal Elements ---
    const bookModalBackdrop = document.getElementById('book-modal-backdrop');
    const bookForm = document.getElementById('book-update-form');
    const bookModalTitle = document.getElementById('book-modal-title');
    const bookModalId = document.getElementById('modal-book-id');
    const bookModalStatus = document.getElementById('modal-book-status');
    const btnBookCancel = document.getElementById('btn-book-cancel');

    // --- Fitness Modal Elements ---
    const fitnessModalBackdrop = document.getElementById('fitness-modal-backdrop');
    const fitnessForm = document.getElementById('fitness-log-form');
    const fitnessModalTitle = document.getElementById('fitness-modal-title');
    const fitnessModalId = document.getElementById('modal-exercise-id');
    const fitnessModalReps = document.getElementById('modal-log-reps');
    const btnFitnessCancel = document.getElementById('btn-fitness-cancel');

    // --- Goal Modal Elements (NEW) ---
    const goalModalBackdrop = document.getElementById('goal-modal-backdrop');
    const goalForm = document.getElementById('goal-update-form');
    const goalModalTitle = document.getElementById('goal-modal-title');
    const goalModalId = document.getElementById('modal-goal-id');
    const goalModalStatus = document.getElementById('modal-goal-status');
    const btnGoalCancel = document.getElementById('btn-goal-cancel');


    // --- 1. Project Click Listeners ---
    const projects = document.querySelectorAll('.project-clickable');
    projects.forEach(project => {
        project.addEventListener('click', () => {
            const id = project.dataset.id;
            const name = project.dataset.name;
            const status = project.dataset.status;
            const progress = project.dataset.progress;

            projectModalTitle.innerText = `Update: ${name}`;
            projectModalId.value = id;
            projectModalStatus.value = status;
            projectModalProgress.value = progress;

            projectModalBackdrop.style.display = 'flex';
        });
    });

    if(projectForm) {
        projectForm.addEventListener('submit', async (e) => {
            e.preventDefault(); 
            const id = projectModalId.value;
            const status = projectModalStatus.value;
            const progress = projectModalProgress.value;
            await updateProject(id, status, progress);
        });
    }
    if(btnProjectCancel) {
        btnProjectCancel.addEventListener('click', () => {
            projectModalBackdrop.style.display = 'none';
        });
        projectModalBackdrop.addEventListener('click', (e) => {
            if (e.target === projectModalBackdrop) {
                projectModalBackdrop.style.display = 'none';
            }
        });
    }

    // --- 2. Book Click Listeners ---
    const books = document.querySelectorAll('.book-clickable');
    books.forEach(book => {
        book.addEventListener('click', () => {
            const id = book.dataset.id;
            const title = book.dataset.title;
            const status = book.dataset.status;

            bookModalTitle.innerText = `Update: ${title}`;
            bookModalId.value = id;
            bookModalStatus.value = status;

            bookModalBackdrop.style.display = 'flex';
        });
    });

    if(bookForm) {
        bookForm.addEventListener('submit', async (e) => {
            e.preventDefault(); 
            const id = bookModalId.value;
            const status = bookModalStatus.value;
            await updateBook(id, status);
        });
    }
    if(btnBookCancel) {
        btnBookCancel.addEventListener('click', () => {
            bookModalBackdrop.style.display = 'none';
        });
        bookModalBackdrop.addEventListener('click', (e) => {
            if (e.target === bookModalBackdrop) {
                bookModalBackdrop.style.display = 'none';
            }
        });
    }

    // --- 3. Fitness Click Listeners ---
    const fitnessGoals = document.querySelectorAll('.fitness-goal-item');
    fitnessGoals.forEach(goal => {
        const logButton = goal.querySelector('.btn-log-workout');
        if (logButton) {
            logButton.addEventListener('click', () => {
                const id = goal.dataset.id;
                const name = goal.dataset.name;

                fitnessModalTitle.innerText = `Log ${name}`;
                fitnessModalId.value = id;
                fitnessModalReps.value = ''; 
                
                fitnessModalBackdrop.style.display = 'flex';
            });
        }
    });

    if(fitnessForm) {
        fitnessForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = fitnessModalId.value;
            const reps = fitnessModalReps.value;
            await logExercise(id, reps);
        });
    }
    if(btnFitnessCancel) {
        btnFitnessCancel.addEventListener('click', () => {
            fitnessModalBackdrop.style.display = 'none';
        });
        fitnessModalBackdrop.addEventListener('click', (e) => {
            if (e.target === fitnessModalBackdrop) {
                fitnessModalBackdrop.style.display = 'none';
            }
        });
    }

    // --- 4. Goal Click Listeners (NEW) ---
    const goals = document.querySelectorAll('.goal-clickable');
    goals.forEach(goal => {
        goal.addEventListener('click', () => {
            const id = goal.dataset.id;
            const status = goal.dataset.status;
            // Get the text from the <h3> tag
            const description = goal.querySelector('.goal-info h3').innerText;

            goalModalTitle.innerText = `Update: ${description}`;
            goalModalId.value = id;
            goalModalStatus.value = status;

            goalModalBackdrop.style.display = 'flex';
        });
    });

    // Handle "Save" for Goals
    if(goalForm) {
        goalForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const id = goalModalId.value;
            const status = goalModalStatus.value;
            await updateGoal(id, status);
        });
    }

    // Close goal modal
    if(btnGoalCancel) {
        btnGoalCancel.addEventListener('click', () => {
            goalModalBackdrop.style.display = 'none';
        });
        goalModalBackdrop.addEventListener('click', (e) => {
            if (e.target === goalModalBackdrop) {
                goalModalBackdrop.style.display = 'none';
            }
        });
    }
});


// --- API Helper Functions ---

async function updateProject(id, status, progress) {
    try {
        const response = await fetch(`/api/projects/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                status: status,
                progress_percent: progress
            })
        });
        if (!response.ok) throw new Error('Failed to update project');
        window.location.reload();
    } catch (err) {
        console.error(err);
        alert('Error updating project. See console.');
    }
}

async function updateBook(id, status) {
    try {
        const response = await fetch(`/api/books/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: status })
        });
        if (!response.ok) throw new Error('Failed to update book');
        window.location.reload();
    } catch (err) {
        console.error(err);
        alert('Error updating book. See console.');
    }
}

async function logExercise(exerciseId, reps) {
    try {
        const today = new Date().toISOString().split('T')[0];
        const response = await fetch(`/api/exercise_logs`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                exercise_id: exerciseId,
                user_id: 1, // Assuming user 1
                log_date: today,
                reps: reps
            })
        });
        if (!response.ok) throw new Error('Failed to log exercise');
        window.location.reload(); 
    } catch (err) {
        console.error(err);
        alert('Error logging exercise. See console.');
    }
}

// NEW Helper function for updating goals
async function updateGoal(goalId, status) {
    try {
        const response = await fetch(`/api/goals/${goalId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: status })
        });
        if (!response.ok) throw new Error('Failed to update goal');
        window.location.reload();
    } catch (err) {
        console.error(err);
        alert('Error updating goal. See console.');
    }
}