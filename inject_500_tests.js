const fs = require('fs')
const path = require('path')

const testDir = path.join(__dirname, 'src', 'controllers', 'test')
const files = fs.readdirSync(testDir).filter(f => f.endsWith('.spec.ts') && f !== 'auth.controller.spec.ts')

files.forEach(file => {
    const fullPath = path.join(testDir, file)
    let content = fs.readFileSync(fullPath, 'utf8')

    // Find all controller describe blocks using a regex
    const describeRegex = /describe\('([A-Za-z]+Controller)', \(\) => {([\s\S]*?)        }\)\n    }\)/g

    content = content.replace(describeRegex, (match, controllerName, innerContent) => {
        // Extract the useCase call and payload
        const reqMatch = innerContent.match(/const request: HttpRequest = (\{[\s\S]*?\n            \})/)
        const mockMatch = innerContent.match(/vi\.mocked\([^\.]+\.([a-zA-Z]+)\)/)

        if (reqMatch && mockMatch) {
            const reqPayload = reqMatch[1]
            const methodName = mockMatch[1]
            const serviceVarMatch = innerContent.match(/vi\.mocked\(([^.]+)\.[a-zA-Z]+\)/)
            const serviceVar = serviceVarMatch ? serviceVarMatch[1] : 'mockService'

            const injectedTest = `
        it('should return 500 if an unknown error occurs', async () => {
            const request: HttpRequest = ${reqPayload}
            const err = new Error('Database connection failed')
            mockAuthService_placeholder.mockRejectedValueOnce(err) // replaced later

            const response = await sut.handle(request)

            expect(response.statusCode).toBe(500)
            expect(response.body).toEqual(err)
        })
    })`
            const finalTest = injectedTest.replace('mockAuthService_placeholder', `${serviceVar}.${methodName}`)
            return match.replace(/        }\)\n    }\)$/, finalTest)
        }
        return match
    })

    fs.writeFileSync(fullPath, content, 'utf8')
})
console.log('Done injecting 500 tests')
