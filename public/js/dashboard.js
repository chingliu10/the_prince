// This function runs when the page is fully loaded
document.addEventListener('DOMContentLoaded', () => {
    
    // Get the current date from the h1 tag (a bit of a hack, but simple)
    // We assume the h1 text is "Daily War: YYYY-MM-DD"
    const h1 = document.querySelector('h1');
    const today = h1.innerText.split(': ')[1];
    const userId = 1; // We'll hard-code user 1 for now

    // Find all the habit blocks
    const habits = document.querySelectorAll('.habit');

    habits.forEach(habit => {
        const habitId = habit.dataset.habitId;
        
        // --- Logic for Boolean (Yes/No) Habits ---
        const toggleButton = habit.querySelector('.btn-toggle');
        if (toggleButton) {
            toggleButton.addEventListener('click', async () => {
                // Find out the *new* status we want to set
                const currentStatus = toggleButton.dataset.completed === 'true';
                const newStatus = !currentStatus;

                await logHabit(userId, habitId, today, newStatus, null);
            });
        }

        // --- Logic for Value (Number) Habits ---
        const logButton = habit.querySelector('.btn-log-value');
        if (logButton) {
            logButton.addEventListener('click', async () => {
                const input = habit.querySelector('input[type="number"]');
                const value = input.value;

                if (value) {
                    await logHabit(userId, habitId, today, true, value);
                }
            });
        }
    });

});


/**
 * A helper function to call our API and log progress
 */
async function logHabit(userId, habitId, date, completed, value) {
    try {
        const response = await fetch('/api/logs', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                user_id: userId,
                habit_id: habitId,
                log_date: date,
                completed: completed,
                logged_value: value
            })
        });

        if (!response.ok) {
            throw new Error('Failed to log habit');
        }

        // If successful, just reload the page to show the update
        window.location.reload();

    } catch (err) {
        console.error('Error in logHabit:', err);
        alert('Could not update habit. See console for details.');
    }
}