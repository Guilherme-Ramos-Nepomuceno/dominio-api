import { HttpRequest } from '../../presentation/protocols'

export interface IRequestAdapter<T> extends HttpRequest {
    body: T
}

export interface ControllerRequest extends HttpRequest {
    userId?: string
    id?: string
    [key: string]: any
}
