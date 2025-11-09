document.addEventListener('DOMContentLoaded', () => {

    // --- Transaction Modal Elements ---
    const transModalBackdrop = document.getElementById('transaction-modal-backdrop');
    const transForm = document.getElementById('transaction-log-form');
    const btnAddTransaction = document.getElementById('btn-add-transaction');
    const btnTransCancel = document.getElementById('btn-trans-cancel');
    const transTypeSelect = document.getElementById('modal-trans-type');
    const transCategorySelect = document.getElementById('modal-trans-category');
    const transContactSelect = document.getElementById('modal-trans-contact');
    const btnAddContactTrans = document.getElementById('btn-add-contact-trans');
    
    // --- Add Debt Modal Elements ---
    const debtModalBackdrop = document.getElementById('debt-modal-backdrop');
    const debtForm = document.getElementById('debt-log-form');
    const btnAddDebt = document.getElementById('btn-add-debt');
    const btnDebtCancel = document.getElementById('btn-debt-cancel');
    const debtContactSelect = document.getElementById('modal-debt-contact');
    const btnAddContactDebt = document.getElementById('btn-add-contact-debt');

    // --- Update Debt Modal Elements (NEW) ---
    const updateDebtModalBackdrop = document.getElementById('update-debt-modal-backdrop');
    const updateDebtForm = document.getElementById('update-debt-form');
    const updateDebtModalTitle = document.getElementById('update-debt-modal-title');
    const updateDebtModalId = document.getElementById('modal-update-debt-id');
    const updateDebtModalStatus = document.getElementById('modal-update-debt-status');
    const updateDebtModalSettled = document.getElementById('modal-update-debt-settled');
    const btnUpdateDebtCancel = document.getElementById('btn-update-debt-cancel');

    // Store data fetched from the API
    let categories = [];
    let contacts = [];

    // --- 1. Transaction Modal Logic ---
    if (btnAddTransaction) {
        btnAddTransaction.addEventListener('click', async () => {
            await fetchData(); 
            updateCategoryDropdown('expense');
            updateContactDropdowns(transContactSelect, true);
            transForm.reset();
            transTypeSelect.value = 'expense';
            transModalBackdrop.style.display = 'flex';
        });
    }

    if (transTypeSelect) {
        transTypeSelect.addEventListener('change', (e) => updateCategoryDropdown(e.target.value));
    }

    if (transForm) {
        transForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await logTransaction();
        });
    }

    if (btnTransCancel) {
        btnTransCancel.addEventListener('click', () => transModalBackdrop.style.display = 'none');
        transModalBackdrop.addEventListener('click', (e) => {
            if (e.target === transModalBackdrop) transModalBackdrop.style.display = 'none';
        });
    }

    // --- 2. Add Debt Modal Logic ---
    if (btnAddDebt) {
        btnAddDebt.addEventListener('click', async () => {
            await fetchData(); 
            updateContactDropdowns(debtContactSelect, false);
            debtForm.reset();
            debtModalBackdrop.style.display = 'flex';
        });
    }

    if (debtForm) {
        debtForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await logDebt();
        });
    }

    if (btnDebtCancel) {
        btnDebtCancel.addEventListener('click', () => debtModalBackdrop.style.display = 'none');
        debtModalBackdrop.addEventListener('click', (e) => {
            if (e.target === debtModalBackdrop) debtModalBackdrop.style.display = 'none';
        });
    }
    
    // --- 3. "Add Contact" Logic ---
    if (btnAddContactTrans) {
        btnAddContactTrans.addEventListener('click', () => addNewContact(transContactSelect));
    }
    
    if (btnAddContactDebt) {
        btnAddContactDebt.addEventListener('click', () => addNewContact(debtContactSelect));
    }

    // --- 4. Update Debt Modal Logic (NEW) ---
    const debtItems = document.querySelectorAll('.debt-clickable');
    debtItems.forEach(item => {
        item.addEventListener('click', () => {
            const id = item.dataset.id;
            const status = item.dataset.status;
            const settled = item.dataset.settledAmount;
            const person = item.querySelector('.debt-info h3').innerText;

            updateDebtModalTitle.innerText = `Update: ${person}`;
            updateDebtModalId.value = id;
            updateDebtModalStatus.value = status;
            updateDebtModalSettled.value = settled || '';

            updateDebtModalBackdrop.style.display = 'flex';
        });
    });

    if (updateDebtForm) {
        updateDebtForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await updateDebt();
        });
    }

    if (btnUpdateDebtCancel) {
        btnUpdateDebtCancel.addEventListener('click', () => updateDebtModalBackdrop.style.display = 'none');
        updateDebtModalBackdrop.addEventListener('click', (e) => {
            if (e.target === updateDebtModalBackdrop) updateDebtModalBackdrop.style.display = 'none';
        });
    }

    // --- Helper Functions ---

    async function fetchData() {
        if (categories.length > 0 && contacts.length > 0) return;
        try {
            const [financeRes, contactsRes] = await Promise.all([
                fetch('/api/finance/1'),
                fetch('/api/finance/contacts/1')
            ]);
            const financeData = await financeRes.json();
            const contactsData = await contactsRes.json();
            categories = financeData.categories || [];
            contacts = contactsData || [];
        } catch (err) {
            console.error('Failed to fetch data:', err);
        }
    }

    function updateCategoryDropdown(type) {
        transCategorySelect.innerHTML = '';
        const filtered = categories.filter(c => c.type === type);
        filtered.forEach(cat => {
            const option = document.createElement('option');
            option.value = cat.category_id;
            option.innerText = cat.name;
            transCategorySelect.appendChild(option);
        });
    }
    
    function updateContactDropdowns(newContact = null) {
        if (newContact) contacts.push(newContact); 

        const allDropdowns = [transContactSelect, debtContactSelect];
        allDropdowns.forEach((selectElement, index) => {
            if (!selectElement) return;
            const includeNone = (index === 0); 
            selectElement.innerHTML = ''; 
            
            if (includeNone) {
                const noneOption = document.createElement('option');
                noneOption.value = "";
                noneOption.innerText = "-- None --";
                selectElement.appendChild(noneOption);
            }
            
            contacts.forEach(contact => {
                const option = document.createElement('option');
                option.value = contact.contact_id;
                option.innerText = contact.name;
                selectElement.appendChild(option);
            });
        });
    }

    async function addNewContact(selectToUpdate) {
        const name = prompt("Enter new contact name:");
        if (!name) return; 
        try {
            const response = await fetch('/api/finance/contact', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ user_id: 1, name: name, type: 'Client' })
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || 'Failed to add contact');
            updateContactDropdowns(data.contact);
            selectToUpdate.value = data.contact.contact_id;
        } catch (err) {
            console.error(err);
            alert(`Error: ${err.message}`);
        }
    }
    
    async function logTransaction() {
        const categoryId = transCategorySelect.value;
        const contactId = transContactSelect.value;
        const amount = document.getElementById('modal-trans-amount').value;
        const description = document.getElementById('modal-trans-desc').value;
        const today = new Date().toISOString().split('T')[0];
        try {
            const response = await fetch('/api/finance/transaction', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_id: 1, category_id: categoryId, contact_id: contactId || null,
                    amount: amount, description: description, transaction_date: today
                })
            });
            if (!response.ok) throw new Error('Failed to log transaction');
            window.location.reload();
        } catch (err) {
            console.error(err);
            alert('Error logging transaction. See console.');
        }
    }
    
    async function logDebt() {
        const type = document.getElementById('modal-debt-type').value;
        const contactId = debtContactSelect.value;
        const amount = document.getElementById('modal-debt-amount').value;
        try {
            const response = await fetch('/api/finance/debt', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    user_id: 1, type: type, contact_id: contactId, initial_amount: amount
                })
            });
            if (!response.ok) throw new Error('Failed to log debt');
            window.location.reload();
        } catch (err) {
            console.error(err);
            alert('Error logging debt. See console.');
        }
    }

    // NEW helper function to update a debt
    async function updateDebt() {
        const id = updateDebtModalId.value;
        const status = updateDebtModalStatus.value;
        const settledAmount = document.getElementById('modal-update-debt-settled').value;
        
        try {
            const response = await fetch(`/api/finance/debt/${id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    status: status,
                    settled_amount: settledAmount || null 
                })
            });
            if (!response.ok) throw new Error('Failed to update debt');
            window.location.reload();
        } catch (err) {
            console.error(err);
            alert('Error updating debt. See console.');
        }
    }
    
    // Initial data load
    fetchData().then(() => {
        updateContactDropdowns(null);
    });
});