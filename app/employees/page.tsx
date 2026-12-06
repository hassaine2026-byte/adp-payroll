// Employees: associate ID, department, status, pay rate, plus an add form.
import { readTable } from "@/lib/db";
import { money } from "@/lib/hours";
import type { Employee } from "@/lib/seed";
import AddEmployeeForm from "@/components/AddEmployeeForm";

export const dynamic = "force-dynamic";

export default async function EmployeesPage() {
  const employees = (await readTable("employees")) as Employee[];
  return (
    <div>
      <h1 className="text-2xl font-bold">Employees</h1>
      <p className="mt-1 text-sm text-gray-600">
        All 5 employees are here from the start, including Tom Alvarez (A-1004).
      </p>
      <div className="mt-4 overflow-x-auto rounded bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-100 text-left">
              <th className="px-3 py-2">Associate ID</th>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Department</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Pay rate</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.associateId} className="border-t">
                <td className="px-3 py-2 font-semibold">{e.associateId}</td>
                <td className="px-3 py-2">{e.name}</td>
                <td className="px-3 py-2">{e.department}</td>
                <td className="px-3 py-2">{e.status}</td>
                <td className="px-3 py-2">${money(e.payRate)}/h</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-6 rounded bg-white p-4 shadow-sm">
        <h2 className="text-base font-semibold">Add employee</h2>
        <AddEmployeeForm />
      </div>
    </div>
  );
}
