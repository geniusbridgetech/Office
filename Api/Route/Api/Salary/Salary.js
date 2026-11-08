const { excuteQuery } = require("../../../Database/db");

/**
 * 1. Get User Salary Details API
 */
const GetUserSalary = async (req, reply) => {
    try {
        const { user_id } = req.body?.data || req.body || {};

        if (!user_id) {
            return reply.send({
                error: "True",
                message: "User ID is required."
            });
        }

        const query = `
            SELECT * FROM user_salary 
            WHERE user_id = ? 
            ORDER BY id DESC LIMIT 1
        `;
        const result = await excuteQuery(query, [user_id]).catch(() => []);
        const salaryData = result && result.length > 0 ? result[0] : null;

        return reply.status(200).send({
            error: "False",
            message: "Salary details retrieved successfully",
            data: salaryData
        });
    } catch (err) {
        console.error("GetUserSalary API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to get salary details",
            details: err.message
        });
    }
};

/**
 * 2. Save / Update User Salary Details API
 */
const SaveUserSalary = async (req, reply) => {
    try {
        const {
            user_id,
            base_salary = 0,
            hourly_rate = 0,
            hra = 0,
            da = 0,
            special_allowance = 0,
            bonus = 0,
            pf_deduction = 0,
            tax_deduction = 0,
            other_deductions = 0,
            net_salary = 0,
            payment_cycle = 'monthly',
            bank_name = '',
            bank_account = '',
            bank_ifsc = '',
            upi_id = '',
            pan_no = '',
            effective_date = null,
            notes = ''
        } = req.body?.data || req.body || {};

        if (!user_id) {
            return reply.send({
                error: "True",
                message: "User ID is required."
            });
        }

        // Check if a salary record already exists
        const existing = await excuteQuery("SELECT id FROM user_salary WHERE user_id = ? LIMIT 1", [user_id]);

        if (existing && existing.length > 0) {
            const updateQuery = `
                UPDATE user_salary SET
                    base_salary = ?,
                    hourly_rate = ?,
                    hra = ?,
                    da = ?,
                    special_allowance = ?,
                    bonus = ?,
                    pf_deduction = ?,
                    tax_deduction = ?,
                    other_deductions = ?,
                    net_salary = ?,
                    payment_cycle = ?,
                    bank_name = ?,
                    bank_account = ?,
                    bank_ifsc = ?,
                    upi_id = ?,
                    pan_no = ?,
                    effective_date = ?,
                    notes = ?,
                    updated_at = NOW()
                WHERE user_id = ?
            `;
            await excuteQuery(updateQuery, [
                parseFloat(base_salary) || 0,
                parseFloat(hourly_rate) || 0,
                parseFloat(hra) || 0,
                parseFloat(da) || 0,
                parseFloat(special_allowance) || 0,
                parseFloat(bonus) || 0,
                parseFloat(pf_deduction) || 0,
                parseFloat(tax_deduction) || 0,
                parseFloat(other_deductions) || 0,
                parseFloat(net_salary) || 0,
                payment_cycle,
                bank_name,
                bank_account,
                bank_ifsc,
                upi_id,
                pan_no,
                effective_date || null,
                notes,
                user_id
            ]);
        } else {
            const insertQuery = `
                INSERT INTO user_salary (
                    user_id, base_salary, hourly_rate, hra, da, special_allowance, bonus,
                    pf_deduction, tax_deduction, other_deductions, net_salary,
                    payment_cycle, bank_name, bank_account, bank_ifsc, upi_id, pan_no,
                    effective_date, notes, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
            `;
            await excuteQuery(insertQuery, [
                user_id,
                parseFloat(base_salary) || 0,
                parseFloat(hourly_rate) || 0,
                parseFloat(hra) || 0,
                parseFloat(da) || 0,
                parseFloat(special_allowance) || 0,
                parseFloat(bonus) || 0,
                parseFloat(pf_deduction) || 0,
                parseFloat(tax_deduction) || 0,
                parseFloat(other_deductions) || 0,
                parseFloat(net_salary) || 0,
                payment_cycle,
                bank_name,
                bank_account,
                bank_ifsc,
                upi_id,
                pan_no,
                effective_date || null,
                notes
            ]);
        }

        return reply.status(200).send({
            error: "False",
            message: "User salary details saved successfully."
        });
    } catch (err) {
        console.error("SaveUserSalary API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to save salary details",
            details: err.message
        });
    }
};

module.exports = {
    GetUserSalary,
    SaveUserSalary
};
