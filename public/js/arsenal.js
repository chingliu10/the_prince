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

    // --- Book Modal Elements (NEW) ---
    const bookModalBackdrop = document.getElementById('book-modal-backdrop');
    const bookForm = document.getElementById('book-update-form');
    const bookModalTitle = document.getElementById('book-modal-title');
    const bookModalId = document.getElementById('modal-book-id');
    const bookModalStatus = document.getElementById('modal-book-status');
    const btnBookCancel = document.getElementById('btn-book-cancel');


    // --- 1. Project Click Listeners ---
    const projects = document.querySelectorAll('.project-clickable');
    projects.forEach(project => {
        project.addEventListener('click', () => {
            // Get data from the project's data- attributes
            const id = project.dataset.id;
            const name = project.dataset.name;
            const status = project.dataset.status;
            const progress = project.dataset.progress;

            // 1. Populate the modal form
            projectModalTitle.innerText = `Update: ${name}`;
            projectModalId.value = id;
            projectModalStatus.value = status;
            projectModalProgress.value = progress;

            // 2. Show the modal
            projectModalBackdrop.style.display = 'flex';
        });
    });

    // Handle the "Save" button for Projects
    projectForm.addEventListener('submit', async (e) => {
        e.preventDefault(); 
        
        const id = projectModalId.value;
        const status = projectModalStatus.value;
        const progress = projectModalProgress.value;

        await updateProject(id, status, progress);
    });

    // Close project modal on "Cancel"
    btnProjectCancel.addEventListener('click', () => {
        projectModalBackdrop.style.display = 'none';
    });
    
    // Close project modal on backdrop click
    projectModalBackdrop.addEventListener('click', (e) => {
        if (e.target === projectModalBackdrop) {
            projectModalBackdrop.style.display = 'none';
        }
    });


    // --- 2. Book Click Listeners (NEW) ---
    const books = document.querySelectorAll('.book-clickable');
    books.forEach(book => {
        book.addEventListener('click', () => {
            // Get data from the book's data- attributes
            const id = book.dataset.id;
            const title = book.dataset.title;
            const status = book.dataset.status;

            // 1. Populate the modal form
            bookModalTitle.innerText = `Update: ${title}`;
            bookModalId.value = id;
            bookModalStatus.value = status;

            // 2. Show the modal
            bookModalBackdrop.style.display = 'flex';
        });
    });

    // Handle the "Save" button for Books
    bookForm.addEventListener('submit', async (e) => {
        e.preventDefault(); 
        
        const id = bookModalId.value;
        const status = bookModalStatus.value;

        await updateBook(id, status);
    });

    // Close book modal on "Cancel"
    btnBookCancel.addEventListener('click', () => {
        bookModalBackdrop.style.display = 'none';
    });

    // Close book modal on backdrop click
    bookModalBackdrop.addEventListener('click', (e) => {
        if (e.target === bookModalBackdrop) {
            bookModalBackdrop.style.display = 'none';
        }
    });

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
        window.location.reload(); // Reload on success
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
        window.location.reload(); // Reload on success
    } catch (err) {
        console.error(err);
        alert('Error updating book. See console.');
    }
}