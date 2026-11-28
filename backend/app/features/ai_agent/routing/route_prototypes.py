"""Public examples used to build the routing index."""

PROTOTYPES = {
    "clinic_healthcare_in_domain": (
        "Find a dermatologist, schedule a consultation, or manage a clinic appointment",
        "Review medical report records, doctor schedules, leave, and clinic earnings",
    ),
    "out_of_domain_reject": (
        "Solve an algebra homework assignment or write a LeetCode solution in Python",
        "Write an unrelated fantasy novel or explain the latest political polls",
    ),
    "cache_global": ("How does the Quick-Clinic dashboard work? Where can I find a doctor?",),
    "cache_private": ("Explain what was in my previous lab report and medical documents",),
    "cache_none": ("Can you clarify or show me what that means?",),
    "no_cache_mutation": ("Book and cancel appointments, update schedule, refund a payment or withdraw funds",),
    "easy": ("Hello. How do I find the appointment tab or contact the clinic?",),
    "medium": ("Find a doctor specializing in dermatology, or explain one blood test report",),
    "complex": ("Compare several reports across dates and find a schedule that works for two specialists",),
}
