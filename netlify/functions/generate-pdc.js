exports.handler = async function (event, context) {
    if (event.httpMethod !== "POST") {
        return { statusCode: 405, body: "Method Not Allowed" };
    }

    try {
        const body = JSON.parse(event.body);
        const promptText = body.prompt;

        if (!promptText) {
            return {
                statusCode: 400,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ error: "No prompt provided" })
            };
        }

        const keys = [
            { name: "Gem 1", key: process.env.GEMINI_API_KEY_1 },
            { name: "Gem 2", key: process.env.GEMINI_API_KEY_2 },
            { name: "Gem 3", key: process.env.GEMINI_API_KEY_3 }
        ];

        let lastError = null;
        let successfulData = null;
        let usedKeyName = "";

        const maxAttempts = keys.length * 2; // Volver al principio si fallan todas (intentar 2 veces)

        for (let i = 0; i < maxAttempts; i++) {
            const currentObj = keys[i % keys.length];
            if (!currentObj.key) continue;

            try {
                // Request against Gemini API
                const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${currentObj.key}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: promptText }] }],
                        generationConfig: {
                            temperature: 0.7,
                            responseMimeType: "application/json"
                        }
                    })
                });

                if (!response.ok) {
                    const errText = await response.text();
                    lastError = { status: response.status, details: errText };
                    console.warn(`[Failover] Failed using ${currentObj.name}: ${response.status} - ${errText}`);
                    continue; // Intentar con la siguiente
                }

                successfulData = await response.json();
                usedKeyName = currentObj.name;
                break; // Éxito, salir del ciclo
            } catch (error) {
                console.warn(`[Failover] Connection error using ${currentObj.name}: ${error.message}`);
                lastError = { error: error.message };
                continue; // Intentar con la siguiente
            }
        }

        if (successfulData) {
            successfulData.usedKey = usedKeyName;
            return {
                statusCode: 200,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(successfulData)
            };
        } else {
            return {
                statusCode: 503,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ error: "All Gemini API keys failed", lastError })
            };
        }
    } catch (error) {
        console.error("Function error:", error);
        return {
            statusCode: 500,
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ error: "Internal Server Error", details: error.message })
        };
    }
};
